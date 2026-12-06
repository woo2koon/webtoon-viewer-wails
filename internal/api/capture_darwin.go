//go:build darwin

package api

/*
#cgo LDFLAGS: -framework ImageIO -framework CoreGraphics -framework CoreFoundation
#include <ImageIO/ImageIO.h>
#include <CoreGraphics/CoreGraphics.h>
#include <CoreFoundation/CoreFoundation.h>
#include <math.h>
#include <stdlib.h>

// nativeCropImage decodes, crops a normalized rectangle, and encodes JPEG/PNG via Apple ImageIO.
static int nativeCropImage(
    const void* inData,
    size_t inLen,
    double normX,
    double normY,
    double normW,
    double normH,
    int outJPEG,
    float jpegQuality,
    void** outData,
    size_t* outLen
) {
    if (!inData || inLen == 0) return -1;

    CFDataRef cfIn = CFDataCreateWithBytesNoCopy(kCFAllocatorDefault, (const UInt8*)inData, (CFIndex)inLen, kCFAllocatorNull);
    if (!cfIn) return -2;

    CGImageSourceRef src = CGImageSourceCreateWithData(cfIn, NULL);
    CFRelease(cfIn);
    if (!src) return -3;

    CGImageRef fullImg = CGImageSourceCreateImageAtIndex(src, 0, NULL);
    CFRelease(src);
    if (!fullImg) return -4;

    size_t origW = CGImageGetWidth(fullImg);
    size_t origH = CGImageGetHeight(fullImg);
    if (origW == 0 || origH == 0) {
        CGImageRelease(fullImg);
        return -5;
    }

    double sx = round(normX * (double)origW);
    double sy = round(normY * (double)origH);
    double sw = round(normW * (double)origW);
    double sh = round(normH * (double)origH);
    if (sx < 0) sx = 0;
    if (sy < 0) sy = 0;
    if (sx >= (double)origW) sx = (double)origW - 1;
    if (sy >= (double)origH) sy = (double)origH - 1;
    if (sw < 1) sw = 1;
    if (sh < 1) sh = 1;
    if (sx + sw > (double)origW) sw = (double)origW - sx;
    if (sy + sh > (double)origH) sh = (double)origH - sy;

    CGImageRef cropped = CGImageCreateWithImageInRect(fullImg, CGRectMake(sx, sy, sw, sh));
    CGImageRelease(fullImg);
    if (!cropped) return -6;

    CFMutableDataRef cfOut = CFDataCreateMutable(kCFAllocatorDefault, 0);
    if (!cfOut) {
        CGImageRelease(cropped);
        return -7;
    }

    CFStringRef uti = outJPEG ? CFSTR("public.jpeg") : CFSTR("public.png");
    CGImageDestinationRef dest = CGImageDestinationCreateWithData(cfOut, uti, 1, NULL);
    if (!dest) {
        CFRelease(cfOut);
        CGImageRelease(cropped);
        return -8;
    }

    if (outJPEG) {
        CFNumberRef qNum = CFNumberCreate(kCFAllocatorDefault, kCFNumberFloatType, &jpegQuality);
        const void* dKeys[1] = { kCGImageDestinationLossyCompressionQuality };
        const void* dVals[1] = { qNum };
        CFDictionaryRef dOpts = CFDictionaryCreate(
            kCFAllocatorDefault, dKeys, dVals, 1,
            &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks
        );
        CGImageDestinationAddImage(dest, cropped, dOpts);
        CFRelease(dOpts);
        CFRelease(qNum);
    } else {
        CGImageDestinationAddImage(dest, cropped, NULL);
    }

    bool ok = CGImageDestinationFinalize(dest);
    CFRelease(dest);
    CGImageRelease(cropped);

    if (!ok) {
        CFRelease(cfOut);
        return -9;
    }

    CFIndex len = CFDataGetLength(cfOut);
    if (len <= 0) {
        CFRelease(cfOut);
        return -10;
    }

    void* buf = malloc((size_t)len);
    if (!buf) {
        CFRelease(cfOut);
        return -11;
    }
    CFDataGetBytes(cfOut, CFRangeMake(0, len), (UInt8*)buf);
    CFRelease(cfOut);

    *outData = buf;
    *outLen = (size_t)len;
    return 0;
}
*/
import "C"
import (
	"strings"
	"unsafe"
)

func nativeFastCropEncode(raw []byte, s CaptureSlice, format string) ([]byte, bool) {
	if len(raw) == 0 {
		return nil, false
	}
	f := strings.ToLower(strings.TrimSpace(format))
	outJPEG := C.int(0)
	if f == "jpeg" || f == "jpg" {
		outJPEG = 1
	}

	var outPtr unsafe.Pointer
	var outLen C.size_t
	rc := C.nativeCropImage(
		unsafe.Pointer(&raw[0]),
		C.size_t(len(raw)),
		C.double(s.SrcX),
		C.double(s.SrcY),
		C.double(s.SrcW),
		C.double(s.SrcH),
		outJPEG,
		C.float(0.95),
		&outPtr,
		&outLen,
	)
	if rc != 0 || outPtr == nil || outLen == 0 {
		if outPtr != nil {
			C.free(outPtr)
		}
		return nil, false
	}
	defer C.free(outPtr)
	return C.GoBytes(outPtr, C.int(outLen)), true
}
