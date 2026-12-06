package api

import (
	"archive/zip"
	"bytes"
	"container/list"
	"fmt"
	"image"
	_ "image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"

	"github.com/oov/psd"
	_ "golang.org/x/image/bmp"
	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

// ImageDimension holds original pixel dimensions probed from image headers.
type ImageDimension struct {
	Width  int `json:"w"`
	Height int `json:"h"`
}

const (
	maxMediaCacheBytes = 192 << 20 // 192 MB in-memory LRU ceiling for resized display/thumb images
	minResizeWidth     = 64
	maxResizeWidth     = 8192
)

type mediaCacheEntry struct {
	key         string
	data        []byte
	contentType string
}

type mediaLRUCache struct {
	mu       sync.Mutex
	ll       *list.List
	items    map[string]*list.Element
	curBytes int64
	maxBytes int64
}

func newMediaLRUCache(maxBytes int64) *mediaLRUCache {
	return &mediaLRUCache{
		ll:       list.New(),
		items:    make(map[string]*list.Element),
		maxBytes: maxBytes,
	}
}

func (c *mediaLRUCache) get(key string) ([]byte, string, bool) {
	if key == "" {
		return nil, "", false
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if elem, ok := c.items[key]; ok {
		c.ll.MoveToFront(elem)
		entry := elem.Value.(mediaCacheEntry)
		return entry.data, entry.contentType, true
	}
	return nil, "", false
}

func (c *mediaLRUCache) set(key string, data []byte, contentType string) {
	if key == "" || len(data) == 0 || int64(len(data)) > c.maxBytes {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if elem, ok := c.items[key]; ok {
		old := elem.Value.(mediaCacheEntry)
		c.curBytes -= int64(len(old.data))
		c.ll.MoveToFront(elem)
		elem.Value = mediaCacheEntry{key: key, data: data, contentType: contentType}
		c.curBytes += int64(len(data))
	} else {
		elem := c.ll.PushFront(mediaCacheEntry{key: key, data: data, contentType: contentType})
		c.items[key] = elem
		c.curBytes += int64(len(data))
	}
	for c.curBytes > c.maxBytes {
		back := c.ll.Back()
		if back == nil {
			break
		}
		entry := back.Value.(mediaCacheEntry)
		c.ll.Remove(back)
		delete(c.items, entry.key)
		c.curBytes -= int64(len(entry.data))
	}
}

var globalMediaCache = newMediaLRUCache(maxMediaCacheBytes)

// Small 4-entry LRU of decoded images so slicing a tall webtoon into 4-8 vertical strips
// only decodes/scales the source image once instead of once per strip.
type decodedSourceEntry struct {
	key   string
	img   image.Image
	origW int
	origH int
}

type decodedSourceLRU struct {
	mu    sync.Mutex
	ll    *list.List
	items map[string]*list.Element
	max   int
}

var globalDecodedSourceCache = &decodedSourceLRU{
	ll:    list.New(),
	items: make(map[string]*list.Element),
	max:   4,
}

func (c *decodedSourceLRU) get(key string) (decodedSourceEntry, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if elem, ok := c.items[key]; ok {
		c.ll.MoveToFront(elem)
		return elem.Value.(decodedSourceEntry), true
	}
	return decodedSourceEntry{}, false
}

func (c *decodedSourceLRU) set(entry decodedSourceEntry) {
	if entry.key == "" || entry.img == nil {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if elem, ok := c.items[entry.key]; ok {
		c.ll.MoveToFront(elem)
		elem.Value = entry
		return
	}
	elem := c.ll.PushFront(entry)
	c.items[entry.key] = elem
	for c.ll.Len() > c.max {
		back := c.ll.Back()
		if back == nil {
			break
		}
		c.ll.Remove(back)
		delete(c.items, back.Value.(decodedSourceEntry).key)
	}
}

// Separate priority lanes so background thumbnail generation never stalls main page turns.
var (
	displayResizeSem = make(chan struct{}, clampWorkers(runtime.NumCPU(), 2, 6))
	thumbResizeSem   = make(chan struct{}, clampWorkers(runtime.NumCPU(), 2, 4))
)

func clampWorkers(n, lo, hi int) int {
	if n < lo {
		return lo
	}
	if n > hi {
		return hi
	}
	return n
}

func probeDimensionFromReader(r io.Reader, ext string) ImageDimension {
	ext = strings.ToLower(ext)
	if ext == ".psd" {
		cfg, _, err := psd.DecodeConfig(r)
		if err != nil {
			return ImageDimension{}
		}
		return ImageDimension{Width: cfg.Rect.Dx(), Height: cfg.Rect.Dy()}
	}
	cfg, _, err := image.DecodeConfig(r)
	if err != nil {
		return ImageDimension{}
	}
	return ImageDimension{Width: cfg.Width, Height: cfg.Height}
}

func probeLocalFileDimension(path string) ImageDimension {
	f, err := os.Open(path)
	if err != nil {
		return ImageDimension{}
	}
	defer f.Close()
	return probeDimensionFromReader(f, filepath.Ext(path))
}

// populateOpenResultDimensions fills res.Dimensions by reading only image headers.
func populateOpenResultDimensions(res *OpenResult) {
	if res == nil || len(res.Files) == 0 {
		return
	}
	dims := make([]ImageDimension, len(res.Files))

	if res.IsZip && res.ZipPath != "" {
		r, err := zip.OpenReader(NormalizeFSPath(res.ZipPath))
		if err != nil {
			res.Dimensions = dims
			return
		}
		defer r.Close()

		byName := make(map[string]*zip.File, len(r.File))
		for _, f := range r.File {
			byName[f.Name] = f
		}
		for i, name := range res.Files {
			zf, ok := byName[name]
			if !ok {
				continue
			}
			rc, openErr := zf.Open()
			if openErr != nil {
				continue
			}
			dims[i] = probeDimensionFromReader(rc, filepath.Ext(name))
			_ = rc.Close()
		}
		res.Dimensions = dims
		return
	}

	// Local files: header probing is tiny I/O; bound concurrency to avoid fd spikes on huge folders.
	const workers = 6
	n := len(res.Files)
	wCount := workers
	if n < wCount {
		wCount = n
	}
	jobs := make(chan int, n)
	for i := 0; i < n; i++ {
		jobs <- i
	}
	close(jobs)

	var wg sync.WaitGroup
	wg.Add(wCount)
	for w := 0; w < wCount; w++ {
		go func() {
			defer wg.Done()
			for idx := range jobs {
				var fullPath string
				if idx < len(res.FullPaths) && res.FullPaths[idx] != "" {
					fullPath = NormalizeFSPath(res.FullPaths[idx])
				} else {
					fullPath = filepath.Join(NormalizeFSPath(res.FolderPath), res.Files[idx])
				}
				dims[idx] = probeLocalFileDimension(fullPath)
			}
		}()
	}
	wg.Wait()
	res.Dimensions = dims
}

func decodeImageBytes(raw []byte, ext string) (image.Image, error) {
	if strings.ToLower(ext) == ".psd" {
		return decodePSDImage(raw)
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	return img, err
}

func isImageOpaque(img image.Image, ext string) bool {
	switch strings.ToLower(ext) {
	case ".jpg", ".jpeg", ".bmp":
		return true
	}
	type opaquer interface {
		Opaque() bool
	}
	if o, ok := img.(opaquer); ok {
		return o.Opaque()
	}
	return false
}

// resizeAndEncode returns a downscaled, web-ready encoding cached in globalMediaCache.
// If the source does not need resizing (already <= targetW or animated GIF), resized is false.
func resizeAndEncode(raw []byte, ext string, targetW int, cacheKey string) (data []byte, contentType string, resized bool, err error) {
	ext = strings.ToLower(ext)
	if ext == ".gif" {
		return nil, "", false, nil
	}
	if targetW < minResizeWidth {
		targetW = minResizeWidth
	} else if targetW > maxResizeWidth {
		targetW = maxResizeWidth
	}

	fullKey := fmt.Sprintf("%s|w=%d", cacheKey, targetW)
	if cached, ct, ok := globalMediaCache.get(fullKey); ok {
		return cached, ct, true, nil
	}

	// Fast-path: check header dimensions before acquiring semaphore.
	dim := probeDimensionFromReader(bytes.NewReader(raw), ext)
	if ext != ".psd" && dim.Width > 0 && dim.Width <= targetW {
		return nil, "", false, nil
	}

	sem := displayResizeSem
	if targetW <= 320 {
		sem = thumbResizeSem
	}
	sem <- struct{}{}
	defer func() { <-sem }()

	// Re-check cache after waiting on semaphore in case another request just populated it.
	if cached, ct, ok := globalMediaCache.get(fullKey); ok {
		return cached, ct, true, nil
	}

	// Native hardware-accelerated path (macOS ImageIO: 15-50x faster on 4K-8K images).
	if out, ct, handled := nativeFastResize(raw, ext, dim.Width, dim.Height, targetW); handled {
		globalMediaCache.set(fullKey, out, ct)
		return out, ct, true, nil
	}

	src, decErr := decodeImageBytes(raw, ext)
	if decErr != nil {
		return nil, "", false, decErr
	}

	bounds := src.Bounds()
	srcW, srcH := bounds.Dx(), bounds.Dy()
	if srcW <= 0 || srcH <= 0 {
		return nil, "", false, fmt.Errorf("invalid image bounds %dx%d", srcW, srcH)
	}

	var outImg image.Image = src
	if srcW > targetW {
		dstW := targetW
		dstH := int(int64(srcH) * int64(dstW) / int64(srcW))
		if dstH < 1 {
			dstH = 1
		}
		// Keep extreme tall thumbnails bounded so sidebar thumbs stay lightweight.
		if targetW <= 320 && dstH > 4096 {
			dstH = 4096
		}
		dst := image.NewRGBA(image.Rect(0, 0, dstW, dstH))
		if srcW >= dstW*4 {
			// Two-step decimation speeds up pure-Go fallback (Windows/Linux) by 4-6x on 7K+ images.
			midW := dstW * 2
			midH := dstH * 2
			mid := image.NewRGBA(image.Rect(0, 0, midW, midH))
			xdraw.NearestNeighbor.Scale(mid, mid.Bounds(), src, bounds, xdraw.Src, nil)
			xdraw.ApproxBiLinear.Scale(dst, dst.Bounds(), mid, mid.Bounds(), xdraw.Src, nil)
		} else {
			xdraw.ApproxBiLinear.Scale(dst, dst.Bounds(), src, bounds, xdraw.Src, nil)
		}
		outImg = dst
	}

	var buf bytes.Buffer
	var ct string
	if isImageOpaque(outImg, ext) {
		q := 88
		if targetW <= 320 {
			q = 78
		}
		if encErr := jpeg.Encode(&buf, outImg, &jpeg.Options{Quality: q}); encErr != nil {
			return nil, "", false, encErr
		}
		ct = "image/jpeg"
	} else {
		enc := &png.Encoder{CompressionLevel: png.BestSpeed}
		if encErr := enc.Encode(&buf, outImg); encErr != nil {
			return nil, "", false, encErr
		}
		ct = "image/png"
	}

	out := buf.Bytes()
	globalMediaCache.set(fullKey, out, ct)
	return out, ct, true, nil
}

func subImageOrCrop(src image.Image, rect image.Rectangle) image.Image {
	type subImager interface {
		SubImage(r image.Rectangle) image.Image
	}
	if si, ok := src.(subImager); ok {
		return si.SubImage(rect)
	}
	dst := image.NewRGBA(image.Rect(0, 0, rect.Dx(), rect.Dy()))
	xdraw.Copy(dst, image.Point{}, src, rect, xdraw.Src, nil)
	return dst
}

// sliceAndEncodeStrip returns a vertical strip [origY, origY+origH) scaled to targetW (or original width if targetW==0).
// Multiple strips of the same tall image reuse globalDecodedSourceCache so the image is decoded only once.
func sliceAndEncodeStrip(raw []byte, ext string, targetW, origY, origH int, cacheKey string) ([]byte, string, error) {
	ext = strings.ToLower(ext)
	if origY < 0 {
		origY = 0
	}
	if origH <= 0 {
		return nil, "", fmt.Errorf("invalid strip height %d", origH)
	}

	stripKey := fmt.Sprintf("%s|w=%d|y=%d|h=%d", cacheKey, targetW, origY, origH)
	if cached, ct, ok := globalMediaCache.get(stripKey); ok {
		return cached, ct, nil
	}

	srcKey := fmt.Sprintf("%s|src|w=%d", cacheKey, targetW)
	entry, ok := globalDecodedSourceCache.get(srcKey)
	if !ok {
		displayResizeSem <- struct{}{}
		entry, ok = globalDecodedSourceCache.get(srcKey)
		if !ok {
			dim := probeDimensionFromReader(bytes.NewReader(raw), ext)
			var img image.Image
			var decErr error

			// If targetW > 0 and native resize succeeds, decode the smaller resized image once.
			if targetW > 0 && (ext == ".psd" || dim.Width == 0 || dim.Width > targetW) {
				if resizedBytes, _, handled := nativeFastResize(raw, ext, dim.Width, dim.Height, targetW); handled {
					img, _, decErr = image.Decode(bytes.NewReader(resizedBytes))
				}
			}
			if img == nil {
				fullImg, err := decodeImageBytes(raw, ext)
				if err != nil {
					<-displayResizeSem
					return nil, "", err
				}
				b := fullImg.Bounds()
				if dim.Width <= 0 {
					dim.Width = b.Dx()
				}
				if dim.Height <= 0 {
					dim.Height = b.Dy()
				}
				if targetW > 0 && b.Dx() > targetW {
					dstW := targetW
					dstH := int(int64(b.Dy()) * int64(dstW) / int64(b.Dx()))
					if dstH < 1 {
						dstH = 1
					}
					dst := image.NewRGBA(image.Rect(0, 0, dstW, dstH))
					xdraw.ApproxBiLinear.Scale(dst, dst.Bounds(), fullImg, b, xdraw.Src, nil)
					img = dst
				} else {
					img = fullImg
				}
			}
			if decErr != nil {
				<-displayResizeSem
				return nil, "", decErr
			}
			if dim.Width <= 0 || dim.Height <= 0 {
				b := img.Bounds()
				dim.Width, dim.Height = b.Dx(), b.Dy()
			}
			entry = decodedSourceEntry{
				key:   srcKey,
				img:   img,
				origW: dim.Width,
				origH: dim.Height,
			}
			globalDecodedSourceCache.set(entry)
		}
		<-displayResizeSem
	}

	b := entry.img.Bounds()
	srcH := b.Dy()
	origTotalH := entry.origH
	if origTotalH <= 0 {
		origTotalH = srcH
	}

	sy0 := int(int64(origY) * int64(srcH) / int64(origTotalH))
	sy1 := int(int64(origY+origH) * int64(srcH) / int64(origTotalH))
	if sy0 < 0 {
		sy0 = 0
	}
	if sy1 > srcH {
		sy1 = srcH
	}
	if sy1 <= sy0 {
		sy1 = sy0 + 1
		if sy1 > srcH {
			sy0 = srcH - 1
			sy1 = srcH
		}
	}

	stripRect := image.Rect(b.Min.X, b.Min.Y+sy0, b.Max.X, b.Min.Y+sy1)
	stripImg := subImageOrCrop(entry.img, stripRect)

	var buf bytes.Buffer
	var ct string
	if isImageOpaque(stripImg, ext) {
		if err := jpeg.Encode(&buf, stripImg, &jpeg.Options{Quality: 88}); err != nil {
			return nil, "", err
		}
		ct = "image/jpeg"
	} else {
		enc := &png.Encoder{CompressionLevel: png.BestSpeed}
		if err := enc.Encode(&buf, stripImg); err != nil {
			return nil, "", err
		}
		ct = "image/png"
	}

	out := buf.Bytes()
	globalMediaCache.set(stripKey, out, ct)
	return out, ct, nil
}
