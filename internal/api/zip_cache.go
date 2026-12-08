package api

import (
	"archive/zip"
	"container/list"
	"io"
	"os"
	"sync"
	"time"
)

const (
	maxZipCacheEntries = 4
	zipCacheIdleTTL    = 2 * time.Minute
)

type cachedZipReader struct {
	path      string
	modTime   int64
	size      int64
	rc        *zip.ReadCloser
	files     map[string]*zip.File
	refCount  int
	evicted   bool
	lastUsed  time.Time
}

type zipReaderLRUCache struct {
	mu    sync.Mutex
	ll    *list.List
	items map[string]*list.Element
	max   int
}

var globalZipCache = &zipReaderLRUCache{
	ll:    list.New(),
	items: make(map[string]*list.Element),
	max:   maxZipCacheEntries,
}

func (c *zipReaderLRUCache) acquire(zipPath string) (*cachedZipReader, error) {
	norm := NormalizeFSPath(zipPath)
	info, err := os.Stat(norm)
	if err != nil {
		return nil, err
	}
	modTime := info.ModTime().UnixNano()
	size := info.Size()
	now := time.Now()

	c.mu.Lock()
	c.pruneIdleLocked(now)
	if elem, ok := c.items[norm]; ok {
		entry := elem.Value.(*cachedZipReader)
		if entry.modTime == modTime && entry.size == size {
			c.ll.MoveToFront(elem)
			entry.refCount++
			entry.lastUsed = now
			c.mu.Unlock()
			return entry, nil
		}
		// File changed on disk: evict stale reader.
		c.evictElemLocked(elem)
	}
	c.mu.Unlock()

	rc, err := zip.OpenReader(norm)
	if err != nil {
		return nil, err
	}
	fileMap := make(map[string]*zip.File, len(rc.File))
	for _, f := range rc.File {
		fileMap[f.Name] = f
	}

	newEntry := &cachedZipReader{
		path:     norm,
		modTime:  modTime,
		size:     size,
		rc:       rc,
		files:    fileMap,
		refCount: 1,
		lastUsed: time.Now(),
	}

	c.mu.Lock()
	if existing, ok := c.items[norm]; ok {
		cur := existing.Value.(*cachedZipReader)
		if cur.modTime == modTime && cur.size == size {
			c.ll.MoveToFront(existing)
			cur.refCount++
			cur.lastUsed = time.Now()
			c.mu.Unlock()
			_ = rc.Close()
			return cur, nil
		}
		c.evictElemLocked(existing)
	}
	elem := c.ll.PushFront(newEntry)
	c.items[norm] = elem
	for c.ll.Len() > c.max {
		back := c.ll.Back()
		if back == nil {
			break
		}
		c.evictElemLocked(back)
	}
	c.mu.Unlock()
	return newEntry, nil
}

func (c *zipReaderLRUCache) release(entry *cachedZipReader) {
	if entry == nil {
		return
	}
	var toClose *zip.ReadCloser
	c.mu.Lock()
	entry.refCount--
	if entry.evicted && entry.refCount <= 0 {
		toClose = entry.rc
		entry.rc = nil
	}
	c.mu.Unlock()
	if toClose != nil {
		_ = toClose.Close()
	}
}

func (c *zipReaderLRUCache) evictElemLocked(elem *list.Element) {
	entry := elem.Value.(*cachedZipReader)
	c.ll.Remove(elem)
	delete(c.items, entry.path)
	entry.evicted = true
	if entry.refCount <= 0 && entry.rc != nil {
		rc := entry.rc
		entry.rc = nil
		_ = rc.Close()
	}
}

func (c *zipReaderLRUCache) pruneIdleLocked(now time.Time) {
	for elem := c.ll.Back(); elem != nil; {
		prev := elem.Prev()
		entry := elem.Value.(*cachedZipReader)
		if entry.refCount <= 0 && now.Sub(entry.lastUsed) > zipCacheIdleTTL {
			c.evictElemLocked(elem)
		}
		elem = prev
	}
}

// CloseZipReaderCache closes all idle cached ZIP readers and clears the cache.
func CloseZipReaderCache() {
	globalZipCache.mu.Lock()
	defer globalZipCache.mu.Unlock()
	for elem := globalZipCache.ll.Back(); elem != nil; {
		prev := elem.Prev()
		globalZipCache.evictElemLocked(elem)
		elem = prev
	}
}

func zipEntryExists(zipPath, internalPath string) bool {
	entry, err := globalZipCache.acquire(zipPath)
	if err != nil {
		return false
	}
	defer globalZipCache.release(entry)
	_, ok := entry.files[internalPath]
	return ok
}

func readZipEntryBytesCached(zipPath, internalPath string) ([]byte, error) {
	entry, err := globalZipCache.acquire(zipPath)
	if err != nil {
		return nil, err
	}
	defer globalZipCache.release(entry)

	f, ok := entry.files[internalPath]
	if !ok {
		return nil, os.ErrNotExist
	}
	rc, openErr := f.Open()
	if openErr != nil {
		return nil, openErr
	}
	defer rc.Close()
	return io.ReadAll(rc)
}
