# Island UI recovery

run **vell: Doctor Island UI** to see each installation, its restore plan and the recommended action. if a change was interrupted, check the reported state before retrying. wait for VS Code updates to finish first.

if VS Code is read-only, check the permissions with your package manager or administrator. then retry Repair or Restore. VS Code may report a corrupt installation while the patch is active.

## how the patch works

- **Apply Island UI** adds a stylesheet, links it in `workbench.html` and updates the checksum in `product.json`. vell checks the target files, backup hashes and write access first. avoid running it during a VS Code update.
- **Restore Classic UI** uses backups only when the manifest and hashes match. otherwise it removes the patch and repairs the checksum.

vell replaces files atomically, writes the stylesheet before linking it and removes the link before cleanup. one per-user lock serializes changes across windows. Linux and macOS keep the lock at `~/.tyrian-night/island.lock`. Windows uses a named pipe. the original paths and markers let vell recognize older patches.
