//go:build darwin

package api

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#include <Cocoa/Cocoa.h>
#include <dispatch/dispatch.h>

static int copyImageBytesToPasteboard(const void* data, size_t len) {
    if (!data || len == 0) return -1;
    __block int rc = 0;

    NSData* nsData = [NSData dataWithBytes:data length:len];
    if (!nsData) return -2;

    void (^block)(void) = ^{
        @autoreleasepool {
            NSImage* img = [[NSImage alloc] initWithData:nsData];
            if (!img) {
                rc = -3;
                return;
            }
            NSPasteboard* pb = [NSPasteboard generalPasteboard];
            [pb clearContents];
            BOOL ok = [pb writeObjects:@[img]];
            rc = ok ? 0 : -4;
        }
    };

    if ([NSThread isMainThread]) {
        block();
    } else {
        dispatch_sync(dispatch_get_main_queue(), block);
    }
    return rc;
}
*/
import "C"
import (
	"errors"
	"fmt"
	"unsafe"
)

// CopyImageToClipboard writes PNG/JPEG image bytes directly to the macOS pasteboard via Cocoa NSPasteboard.
func CopyImageToClipboard(rawBytes []byte) error {
	if len(rawBytes) == 0 {
		return errors.New("empty image bytes")
	}
	rc := C.copyImageBytesToPasteboard(unsafe.Pointer(&rawBytes[0]), C.size_t(len(rawBytes)))
	if rc != 0 {
		return fmt.Errorf("NSPasteboard copy failed (rc=%d)", int(rc))
	}
	return nil
}
