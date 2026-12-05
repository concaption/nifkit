import { tokens, type Hit } from "./codeutil";

// Linux errno values (x86_64 / generic asm-generic/errno.h). [number, name, short meaning, hint]
export type Errno = [number, string, string, string?];

export const ERRNO: Errno[] = [
  [1, "EPERM", "Operation not permitted", "The caller lacks the privilege, for example a non-root process changing ownership or sending a signal to another user's process."],
  [2, "ENOENT", "No such file or directory", "A path component does not exist. Check the path, the working directory and that the file was created first."],
  [3, "ESRCH", "No such process", "The PID does not exist or has already exited."],
  [4, "EINTR", "Interrupted system call", "A signal arrived during a blocking call. Retry the call (or use SA_RESTART)."],
  [5, "EIO", "Input/output error", "Low level I/O failure, often a failing disk, a lost NFS mount or a disconnected device."],
  [6, "ENXIO", "No such device or address", "The device file exists but the device is missing, or a FIFO was opened for writing with no reader."],
  [7, "E2BIG", "Argument list too long", "The command line plus environment exceeds ARG_MAX. Use xargs or pass a file list."],
  [8, "ENOEXEC", "Exec format error", "The file is not a valid executable for this machine: wrong architecture, missing shebang or a corrupt binary."],
  [9, "EBADF", "Bad file descriptor", "The descriptor is closed or was opened in the wrong mode (for example writing to a read-only fd)."],
  [10, "ECHILD", "No child processes", "wait() was called with no children to wait for, or SIGCHLD is ignored."],
  [11, "EAGAIN", "Resource temporarily unavailable", "Non-blocking I/O would block, or a resource limit was hit (threads, processes). Same value as EWOULDBLOCK."],
  [12, "ENOMEM", "Cannot allocate memory", "Out of memory or address space, or a memory limit (cgroup, ulimit -v) was hit."],
  [13, "EACCES", "Permission denied", "File permission bits, ACLs, SELinux/AppArmor or a noexec mount block the access. Check ownership and every directory on the path."],
  [14, "EFAULT", "Bad address", "A pointer passed to a system call points outside the process address space. Usually a bug."],
  [15, "ENOTBLK", "Block device required", "A block device was expected, for example by mount."],
  [16, "EBUSY", "Device or resource busy", "The resource is in use: unmounting a busy filesystem, or a locked device."],
  [17, "EEXIST", "File exists", "Creating something that already exists (O_CREAT|O_EXCL, mkdir, link)."],
  [18, "EXDEV", "Invalid cross-device link", "rename() or link() across filesystems. Copy then delete instead."],
  [19, "ENODEV", "No such device", "The device or filesystem type is not supported or not present."],
  [20, "ENOTDIR", "Not a directory", "A path component that should be a directory is a file."],
  [21, "EISDIR", "Is a directory", "A file operation was attempted on a directory, such as opening it for writing."],
  [22, "EINVAL", "Invalid argument", "An argument is out of range or a flag combination is not allowed."],
  [23, "ENFILE", "Too many open files in system", "The system-wide file table is full (fs.file-max)."],
  [24, "EMFILE", "Too many open files", "This process hit its descriptor limit. Raise ulimit -n or fix a descriptor leak."],
  [25, "ENOTTY", "Inappropriate ioctl for device", "A terminal operation was used on something that is not a terminal."],
  [26, "ETXTBSY", "Text file busy", "Writing to an executable that is currently running, or executing a file open for writing."],
  [27, "EFBIG", "File too large", "The file exceeds the maximum size for the filesystem or RLIMIT_FSIZE."],
  [28, "ENOSPC", "No space left on device", "The disk is full, or out of inodes (check df -i), or an inotify watch limit was hit."],
  [29, "ESPIPE", "Illegal seek", "lseek() on a pipe, socket or FIFO."],
  [30, "EROFS", "Read-only file system", "The filesystem is mounted read-only, sometimes after the kernel remounted it because of errors."],
  [31, "EMLINK", "Too many links", "The file has the maximum number of hard links, or a directory has too many subdirectories."],
  [32, "EPIPE", "Broken pipe", "Writing to a pipe or socket whose reader has closed. Usually also raises SIGPIPE."],
  [33, "EDOM", "Numerical argument out of domain", "A math function got an argument outside its domain, such as sqrt(-1)."],
  [34, "ERANGE", "Numerical result out of range", "The result does not fit the type, or a buffer was too small."],
  [35, "EDEADLK", "Resource deadlock avoided", "Taking the lock would deadlock. Same value as EDEADLOCK."],
  [36, "ENAMETOOLONG", "File name too long", "A path or a path component exceeds PATH_MAX or NAME_MAX."],
  [37, "ENOLCK", "No locks available", "The system lock table is full or NFS locking is unavailable."],
  [38, "ENOSYS", "Function not implemented", "The system call does not exist on this kernel, or is blocked by seccomp."],
  [39, "ENOTEMPTY", "Directory not empty", "rmdir() or rename() onto a non-empty directory."],
  [40, "ELOOP", "Too many levels of symbolic links", "A symlink loop, or O_NOFOLLOW on a symlink."],
  [42, "ENOMSG", "No message of desired type", "No message of the requested type in a System V message queue."],
  [43, "EIDRM", "Identifier removed", "The IPC object was removed while in use."],
  [44, "ECHRNG", "Channel number out of range"],
  [45, "EL2NSYNC", "Level 2 not synchronized"],
  [46, "EL3HLT", "Level 3 halted"],
  [47, "EL3RST", "Level 3 reset"],
  [48, "ELNRNG", "Link number out of range"],
  [49, "EUNATCH", "Protocol driver not attached"],
  [50, "ENOCSI", "No CSI structure available"],
  [51, "EL2HLT", "Level 2 halted"],
  [52, "EBADE", "Invalid exchange"],
  [53, "EBADR", "Invalid request descriptor"],
  [54, "EXFULL", "Exchange full"],
  [55, "ENOANO", "No anode"],
  [56, "EBADRQC", "Invalid request code"],
  [57, "EBADSLT", "Invalid slot"],
  [59, "EBFONT", "Bad font file format"],
  [60, "ENOSTR", "Device not a stream"],
  [61, "ENODATA", "No data available", "No data, for example a missing extended attribute (getxattr)."],
  [62, "ETIME", "Timer expired"],
  [63, "ENOSR", "Out of streams resources"],
  [64, "ENONET", "Machine is not on the network"],
  [65, "ENOPKG", "Package not installed"],
  [66, "EREMOTE", "Object is remote"],
  [67, "ENOLINK", "Link has been severed"],
  [68, "EADV", "Advertise error"],
  [69, "ESRMNT", "Srmount error"],
  [70, "ECOMM", "Communication error on send"],
  [71, "EPROTO", "Protocol error", "A protocol level error, for example a malformed response or TLS failure under the hood."],
  [72, "EMULTIHOP", "Multihop attempted"],
  [73, "EDOTDOT", "RFS specific error"],
  [74, "EBADMSG", "Bad message", "A corrupt message was received, or a filesystem found inconsistent data."],
  [75, "EOVERFLOW", "Value too large for defined data type", "Often a 32-bit program reading a file over 2 GB without large file support."],
  [76, "ENOTUNIQ", "Name not unique on network"],
  [77, "EBADFD", "File descriptor in bad state"],
  [78, "EREMCHG", "Remote address changed"],
  [79, "ELIBACC", "Can not access a needed shared library"],
  [80, "ELIBBAD", "Accessing a corrupted shared library"],
  [81, "ELIBSCN", ".lib section in a.out corrupted"],
  [82, "ELIBMAX", "Attempting to link in too many shared libraries"],
  [83, "ELIBEXEC", "Cannot exec a shared library directly"],
  [84, "EILSEQ", "Invalid or incomplete multibyte or wide character", "Text is not valid in the current encoding, usually not valid UTF-8."],
  [85, "ERESTART", "Interrupted system call should be restarted"],
  [86, "ESTRPIPE", "Streams pipe error"],
  [87, "EUSERS", "Too many users"],
  [88, "ENOTSOCK", "Socket operation on non-socket", "A socket call was made on a descriptor that is not a socket."],
  [89, "EDESTADDRREQ", "Destination address required", "sendto() on an unconnected socket without an address."],
  [90, "EMSGSIZE", "Message too long", "The datagram is larger than the socket buffer or the path MTU allows."],
  [91, "EPROTOTYPE", "Protocol wrong type for socket"],
  [92, "ENOPROTOOPT", "Protocol not available", "The socket option is not supported at this level."],
  [93, "EPROTONOSUPPORT", "Protocol not supported"],
  [94, "ESOCKTNOSUPPORT", "Socket type not supported"],
  [95, "EOPNOTSUPP", "Operation not supported", "The operation is not supported by this socket, file or filesystem. Same value as ENOTSUP."],
  [96, "EPFNOSUPPORT", "Protocol family not supported"],
  [97, "EAFNOSUPPORT", "Address family not supported by protocol", "For example IPv6 on a host with IPv6 disabled."],
  [98, "EADDRINUSE", "Address already in use", "Another process is listening on that port, or the socket is in TIME_WAIT. Find it with ss -ltnp or set SO_REUSEADDR."],
  [99, "EADDRNOTAVAIL", "Cannot assign requested address", "Binding to an IP the host does not have, or the ephemeral port range is exhausted."],
  [100, "ENETDOWN", "Network is down"],
  [101, "ENETUNREACH", "Network is unreachable", "No route to the destination network. Check the routing table and default gateway."],
  [102, "ENETRESET", "Network dropped connection on reset"],
  [103, "ECONNABORTED", "Software caused connection abort", "The connection was aborted locally, often by a timeout or a firewall."],
  [104, "ECONNRESET", "Connection reset by peer", "The other side closed abruptly (RST): a crashed server, a proxy timeout or a load balancer dropping idle connections."],
  [105, "ENOBUFS", "No buffer space available", "Kernel socket buffers are exhausted."],
  [106, "EISCONN", "Transport endpoint is already connected"],
  [107, "ENOTCONN", "Transport endpoint is not connected", "Using a socket that is not connected, or a FUSE mount whose daemon died."],
  [108, "ESHUTDOWN", "Cannot send after transport endpoint shutdown"],
  [109, "ETOOMANYREFS", "Too many references: cannot splice"],
  [110, "ETIMEDOUT", "Connection timed out", "No response in time. A firewall dropping packets, a down host or a slow server."],
  [111, "ECONNREFUSED", "Connection refused", "Nothing is listening on that host and port, or a firewall rejects it. Check the service is up and bound to the right interface."],
  [112, "EHOSTDOWN", "Host is down"],
  [113, "EHOSTUNREACH", "No route to host", "The host is unreachable, often a firewall REJECT with icmp-host-prohibited."],
  [114, "EALREADY", "Operation already in progress", "A non-blocking connect() is still in progress."],
  [115, "EINPROGRESS", "Operation now in progress", "Normal for a non-blocking connect(). Wait for writability, then check SO_ERROR."],
  [116, "ESTALE", "Stale file handle", "An NFS file handle is no longer valid, often after the file was deleted on the server. Remount."],
  [117, "EUCLEAN", "Structure needs cleaning", "Filesystem corruption detected. Run fsck."],
  [118, "ENOTNAM", "Not a XENIX named type file"],
  [119, "ENAVAIL", "No XENIX semaphores available"],
  [120, "EISNAM", "Is a named type file"],
  [121, "EREMOTEIO", "Remote I/O error"],
  [122, "EDQUOT", "Disk quota exceeded", "The user or group quota is used up."],
  [123, "ENOMEDIUM", "No medium found"],
  [124, "EMEDIUMTYPE", "Wrong medium type"],
  [125, "ECANCELED", "Operation canceled", "An asynchronous operation was cancelled."],
  [126, "ENOKEY", "Required key not available"],
  [127, "EKEYEXPIRED", "Key has expired"],
  [128, "EKEYREVOKED", "Key has been revoked"],
  [129, "EKEYREJECTED", "Key was rejected by service"],
  [130, "EOWNERDEAD", "Owner died", "A robust mutex owner exited while holding it."],
  [131, "ENOTRECOVERABLE", "State not recoverable"],
  [132, "ERFKILL", "Operation not possible due to RF-kill"],
  [133, "EHWPOISON", "Memory page has hardware error"],
];

export const ERRNO_ALIASES: Record<string, string> = { EWOULDBLOCK: "EAGAIN", EDEADLOCK: "EDEADLK", ENOTSUP: "EOPNOTSUPP" };

const byNum = new Map(ERRNO.map((e) => [e[0], e]));
const byName = new Map(ERRNO.map((e) => [e[1], e]));

export function errnoHits(q: string): Hit[] {
  const out: Hit[] = [];
  const seen = new Set<number>();
  const add = (e: (typeof ERRNO)[number], alias?: string) => {
    if (seen.has(e[0])) return;
    seen.add(e[0]);
    out.push({ family: "errno", code: String(e[0]), name: alias ? `${e[1]} (${alias})` : e[1], meaning: e[2], hint: e[3], variant: "error" });
  };
  for (const tk of tokens(q)) {
    if (/^-?\d+$/.test(tk)) {
      const e = byNum.get(Math.abs(Number(tk)));
      if (e) add(e);
      continue;
    }
    const up = tk.toUpperCase();
    const alias = ERRNO_ALIASES[up];
    const e = byName.get(alias ?? up);
    if (e) add(e, alias ? up : undefined);
  }
  // free text: match meaning words, e.g. "connection refused"
  if (!out.length && q.trim().length > 3) {
    const s = q.trim().toLowerCase();
    for (const e of ERRNO) if (e[2].toLowerCase().includes(s)) add(e);
  }
  return out;
}

