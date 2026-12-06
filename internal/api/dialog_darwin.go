//go:build darwin

package api

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa -framework UniformTypeIdentifiers
#include <Cocoa/Cocoa.h>
#include <dispatch/dispatch.h>
#include <stdlib.h>

// runNativeOpenPanel runs NSOpenPanel via [panel runModal] on the main queue,
// avoiding Wails v2's beginSheetModalForWindow immediate-dismiss issue on macOS.
static char* runNativeOpenPanel(const char* title, int allowFiles, int allowDirs, int allowMulti, const char* csvExts) {
    __block char* resultJSON = NULL;

    void (^block)(void) = ^{
        @autoreleasepool {
            [NSApp activateIgnoringOtherApps:YES];

            NSOpenPanel* panel = [NSOpenPanel openPanel];
            if (title && title[0] != '\0') {
                [panel setMessage:[NSString stringWithUTF8String:title]];
            }
            [panel setCanChooseFiles:(allowFiles != 0)];
            [panel setCanChooseDirectories:(allowDirs != 0)];
            [panel setAllowsMultipleSelection:(allowMulti != 0)];
            [panel setCanCreateDirectories:(allowDirs != 0)];
            [panel setResolvesAliases:YES];

            if (allowFiles && csvExts && csvExts[0] != '\0') {
                NSString* extStr = [NSString stringWithUTF8String:csvExts];
                NSArray<NSString*>* exts = [extStr componentsSeparatedByString:@","];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
                [panel setAllowedFileTypes:exts];
#pragma clang diagnostic pop
                [panel setAllowsOtherFileTypes:YES];
            }

            NSModalResponse resp = [panel runModal];
            if (resp == NSModalResponseOK) {
                NSMutableArray<NSString*>* paths = [NSMutableArray array];
                for (NSURL* url in [panel URLs]) {
                    if ([url path]) {
                        [paths addObject:[url path]];
                    }
                }
                NSData* data = [NSJSONSerialization dataWithJSONObject:paths options:0 error:nil];
                if (data) {
                    NSString* json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
                    if (json) {
                        resultJSON = strdup([json UTF8String]);
                    }
                }
            }
        }
    };

    if ([NSThread isMainThread]) {
        block();
    } else {
        dispatch_sync(dispatch_get_main_queue(), block);
    }
    return resultJSON;
}
*/
import "C"
import (
	"context"
	"encoding/json"
	"strings"
	"unsafe"
)

func openNativeFolderDialog(_ context.Context, title string) (string, error) {
	cTitle := C.CString(title)
	defer C.free(unsafe.Pointer(cTitle))

	res := C.runNativeOpenPanel(cTitle, 0, 1, 0, nil)
	if res == nil {
		return "", nil
	}
	defer C.free(unsafe.Pointer(res))

	var paths []string
	if err := json.Unmarshal([]byte(C.GoString(res)), &paths); err != nil || len(paths) == 0 {
		return "", err
	}
	return paths[0], nil
}

func openNativeFilesDialog(_ context.Context, title string, exts []string) ([]string, error) {
	cTitle := C.CString(title)
	defer C.free(unsafe.Pointer(cTitle))

	var cExts *C.char
	if len(exts) > 0 {
		cExts = C.CString(strings.Join(exts, ","))
		defer C.free(unsafe.Pointer(cExts))
	}

	res := C.runNativeOpenPanel(cTitle, 1, 0, 1, cExts)
	if res == nil {
		return nil, nil
	}
	defer C.free(unsafe.Pointer(res))

	var paths []string
	if err := json.Unmarshal([]byte(C.GoString(res)), &paths); err != nil {
		return nil, err
	}
	return paths, nil
}
