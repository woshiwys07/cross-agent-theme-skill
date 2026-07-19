# Safety and recovery

- Pin Provider versions. Do not use runtime `latest` dependencies.
- Create a pending receipt before every mutation.
- Keep Provider raw output and error details.
- Do not modify `app.asar`, installation directories or user databases.
- Do not execute theme JavaScript, remote CSS, `@import`, or unknown network resources.
- Do not terminate or restart a process without explicit approval.
- Keep CodeDrobe CDP connections on the loopback interface.
- Stop when software versions do not match verified evidence.
- Attempt the declared Provider restore after a partial apply failure.
- Preserve receipts, backups and logs when restore fails.
- Treat repeated page-specific selector patches as an unmaintainable route.

After restore, confirm that the software starts, the Provider root marker is gone, core navigation/input still works, and a repeated restore is harmless.
