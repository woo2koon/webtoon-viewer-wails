//go:build darwin

package api

/*
#cgo LDFLAGS: -framework ImageIO -framework CoreGraphics -framework CoreFoundation
#include <ImageIO/ImageIO.h>
#include <CoreGraphics/CoreGraphics.h>
#include <CoreFoundation/CoreFoundation.h>
#include <stdlib.h>

// nativeResizeImage decodes and downscales raw image bytes using Apple's hardware-accelerated
// ImageIO (including fast JPEG DCT subsampled decoding). Returns malloc'd output buffer.
static int nativeResizeImage(
    const void* inData,
    size_t inLen,
    int maxPixelSize,
    float jpegQuality,
    void** outData,
    size_t* outLen,
    int* outIsPNG
) {
    if (!inData || inLen == 0 || maxPixelSize <= 0) {
        return -1;
    }

    CFDataRef cfIn = CFDataCreateWithBytesNoCopy(kCFAllocatorDefault, (const UInt8*)inData, (CFIndex)inLen, kCFAllocatorNull);
    if (!cfIn) return -2;

    CGImageSourceRef src = CGImageSourceCreateWithData(cfIn, NULL);
    CFRelease(cfIn);
    if (!src) return -3;

    CFNumberRef maxPx = CFNumberCreate(kCFAllocatorDefault, kCFNumberIntType, &maxPixelSize);
    const void* keys[4] = {
        kCGImageSourceCreateThumbnailFromImageAlways,
        kCGImageSourceThumbnailMaxPixelSize,
        kCGImageSourceCreateThumbnailWithTransform,
        kCGImageSourceShouldCacheImmediately
    };
    const void* vals[4] = {
        kCFBooleanTrue,
        maxPx,
        kCFBooleanTrue,
        kCFBooleanFalse
    };
    CFDictionaryRef opts = CFDictionaryCreate(
        kCFAllocatorDefault, keys, vals, 4,
        &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks
    );
    CFRelease(maxPx);

    CGImageRef thumb = CGImageSourceCreateThumbnailAtIndex(src, 0, opts);
    CFRelease(opts);
    CFRelease(src);
    if (!thumb) return -4;

    CGImageAlphaInfo alpha = CGImageGetAlphaInfo(thumb);
    int hasAlpha = (
        alpha != kCGImageAlphaNone &&
        alpha != kCGImageAlphaNoneSkipLast &&
        alpha != kCGImageAlphaNoneSkipFirst
    );

    CFMutableDataRef cfOut = CFDataCreateMutable(kCFAllocatorDefault, 0);
    if (!cfOut) {
        CGImageRelease(thumb);
        return -5;
    }

    CFStringRef uti = hasAlpha ? CFSTR("public.png") : CFSTR("public.jpeg");
    CGImageDestinationRef dest = CGImageDestinationCreateWithData(cfOut, uti, 1, NULL);
    if (!dest) {
        CFRelease(cfOut);
        CGImageRelease(thumb);
        return -6;
    }

    if (!hasAlpha) {
        CFNumberRef qNum = CFNumberCreate(kCFAllocatorDefault, kCFNumberFloatType, &jpegQuality);
        const void* dKeys[1] = { kCGImageDestinationLossyCompressionQuality };
        const void* dVals[1] = { qNum };
        CFDictionaryRef dOpts = CFDictionaryCreate(
            kCFAllocatorDefault, dKeys, dVals, 1,
            &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks
        );
        CGImageDestinationAddImage(dest, thumb, dOpts);
        CFRelease(dOpts);
        CFRelease(qNum);
    } else {
        CGImageDestinationAddImage(dest, thumb, NULL);
    }

    bool ok = CGImageDestinationFinalize(dest);
    CFRelease(dest);
    CGImageRelease(thumb);

    if (!ok) {
        CFRelease(cfOut);
        return -7;
    }

    CFIndex len = CFDataGetLength(cfOut);
    if (len <= 0) {
        CFRelease(cfOut);
        return -8;
    }

    void* buf = malloc((size_t)len);
    if (!buf) {
        CFRelease(cfOut);
        return -9;
    }
    CFDataGetBytes(cfOut, CFRangeMake(0, len), (UInt8*)buf);
    CFRelease(cfOut);

    *outData = buf;
    *outLen = (size_t)len;
    *outIsPNG = hasAlpha;
    return 0;
}
*/
import "C"
import (
	"fmt"
	"unsafe"
)

// nativeFastResize uses Apple ImageIO on macOS for 15-50x faster hardware/DCT downscaling.
// Returns handled=false if the caller should fall back to pure-Go decoding (e.g. exotic PSD).
func nativeFastResize(raw []byte, ext string, srcW, srcH, targetW int) (out []byte, contentType string, handled bool) {
	if len(raw) == 0 || targetW <= 0 {
		return nil, "", false
	}

	// Compute max(dstW, dstH) because kCGImageSourceThumbnailMaxPixelSize bounds the longest edge.
	maxPx := targetW
	if srcW > 0 && srcH > 0 {
		dstH := int(int64(srcH) * int64(targetW) / int64(srcW))
		if dstH < 1 {
			dstH = 1
		}
		if targetW <= 320 && dstH > 4096 {
			dstH = 4096
		}
		if dstH > maxPx {
			maxPx = dstH
		}
		// Allow tall webtoon strips up to 32768px on macOS ImageIO instead of falling back to slow Go.
		if maxPx > 32768 {
			if targetW <= 320 {
				maxPx = 4096
			} else {
				return nil, "", false
			}
		}
	}

	quality := C.float(0.86)
	if targetW <= 320 {
		quality = C.float(0.72)
	}

	var outPtr unsafe.Pointer
	var outLen C.size_t
	var isPNG C.int

	rc := C.nativeResizeImage(
		unsafe.Pointer(&raw[0]),
		C.size_t(len(raw)),
		C.int(maxPx),
		quality,
		&outPtr,
		&outLen,
		&isPNG,
	)
	if rc != 0 || outPtr == nil || outLen == 0 {
		if outPtr != nil {
			C.free(outPtr)
		}
		return nil, "", false
	}
	defer C.free(outPtr)

	result := C.GoBytes(outPtr, C.int(outLen))
	ct := "image/jpeg"
	if isPNG != 0 {
		ct = "image/png"
	}
	_ = fmt.Sprintf // keep fmt available if debug needed
	return result, ct, true
}
