package api

import (
	"bytes"
	"container/list"
	"encoding/base64"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"sync"

	"github.com/oov/psd"
)

const maxPSDCacheEntries = 24

type psdCacheItem struct {
	key string
	png []byte
}

type psdLRUCache struct {
	mu    sync.Mutex
	ll    *list.List
	items map[string]*list.Element
}

var globalPSDCache = &psdLRUCache{
	ll:    list.New(),
	items: make(map[string]*list.Element),
}

func (c *psdLRUCache) get(key string) ([]byte, bool) {
	if key == "" {
		return nil, false
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if elem, ok := c.items[key]; ok {
		c.ll.MoveToFront(elem)
		return elem.Value.(psdCacheItem).png, true
	}
	return nil, false
}

func (c *psdLRUCache) set(key string, data []byte) {
	if key == "" || len(data) == 0 {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if elem, ok := c.items[key]; ok {
		c.ll.MoveToFront(elem)
		elem.Value = psdCacheItem{key: key, png: data}
		return
	}
	elem := c.ll.PushFront(psdCacheItem{key: key, png: data})
	c.items[key] = elem
	for c.ll.Len() > maxPSDCacheEntries {
		back := c.ll.Back()
		if back == nil {
			break
		}
		c.ll.Remove(back)
		delete(c.items, back.Value.(psdCacheItem).key)
	}
}

func decodePSDImage(rawBytes []byte) (rendered image.Image, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("psd decode panic: %v", r)
			rendered = nil
		}
	}()

	doc, _, decodeErr := psd.Decode(bytes.NewReader(rawBytes), &psd.DecodeOptions{
		SkipMergedImage: false,
	})
	if decodeErr != nil {
		return nil, decodeErr
	}

	if doc.Picker != nil {
		return normalizeToNRGBA(doc.Picker), nil
	}
	canvasRect := doc.Config.Rect
	if canvasRect.Empty() {
		return nil, errors.New("empty PSD canvas bounds")
	}
	canvas := image.NewNRGBA(canvasRect)
	compositeLayers(canvas, doc.Layer)
	return canvas, nil
}

// DecodePSDToPNG decodes PSD bytes to PNG bytes with an in-memory LRU cache.
func DecodePSDToPNG(rawBytes []byte, cacheKey string) (out []byte, err error) {
	if cached, ok := globalPSDCache.get(cacheKey); ok {
		return cached, nil
	}

	rendered, err := decodePSDImage(rawBytes)
	if err != nil {
		return nil, err
	}

	var buf bytes.Buffer
	enc := &png.Encoder{CompressionLevel: png.BestSpeed}
	if encodeErr := enc.Encode(&buf, rendered); encodeErr != nil {
		return nil, encodeErr
	}

	out = buf.Bytes()
	globalPSDCache.set(cacheKey, out)
	return out, nil
}

// DecodePSDToDataURL converts raw PSD bytes into a PNG data URL.
func DecodePSDToDataURL(rawBytes []byte) (string, error) {
	pngBytes, err := DecodePSDToPNG(rawBytes, "")
	if err != nil {
		return "", err
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes), nil
}

func normalizeToNRGBA(src image.Image) *image.NRGBA {
	if nrgba, ok := src.(*image.NRGBA); ok {
		return nrgba
	}
	b := src.Bounds()
	dst := image.NewNRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	draw.Draw(dst, dst.Bounds(), src, b.Min, draw.Src)
	return dst
}

func compositeLayers(canvas *image.NRGBA, layers []psd.Layer) {
	for i := range layers {
		layer := &layers[i]
		if !layer.Visible() {
			continue
		}
		if layer.Folder() && len(layer.Layer) > 0 {
			compositeLayers(canvas, layer.Layer)
			continue
		}
		if layer.Picker == nil || layer.Rect.Empty() {
			continue
		}
		targetRect := layer.Rect.Intersect(canvas.Bounds())
		if targetRect.Empty() {
			continue
		}
		srcPt := targetRect.Min
		if layer.Opacity == 255 {
			draw.Draw(canvas, targetRect, layer.Picker, srcPt, draw.Over)
		} else if layer.Opacity > 0 {
			mask := image.NewUniform(color.Alpha{A: layer.Opacity})
			draw.DrawMask(canvas, targetRect, layer.Picker, srcPt, mask, image.Point{}, draw.Over)
		}
	}
}
