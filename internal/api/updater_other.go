//go:build !windows

package api

import "errors"

func launchWindowsSelfUpdate(pid int, newExePath, targetExePath string) error {
	return errors.New("windows self-update is only supported on Windows")
}
