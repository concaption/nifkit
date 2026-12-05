// Common Windows error codes: Win32 (winerror.h), HRESULT and NTSTATUS (ntstatus.h).
export type WinCode = [number, string, string];

export const WIN32: WinCode[] = [
  [0, "ERROR_SUCCESS", "The operation completed successfully."],
  [1, "ERROR_INVALID_FUNCTION", "Incorrect function."],
  [2, "ERROR_FILE_NOT_FOUND", "The system cannot find the file specified."],
  [3, "ERROR_PATH_NOT_FOUND", "The system cannot find the path specified."],
  [4, "ERROR_TOO_MANY_OPEN_FILES", "The system cannot open the file."],
  [5, "ERROR_ACCESS_DENIED", "Access is denied."],
  [6, "ERROR_INVALID_HANDLE", "The handle is invalid."],
  [8, "ERROR_NOT_ENOUGH_MEMORY", "Not enough memory resources are available to process this command."],
  [13, "ERROR_INVALID_DATA", "The data is invalid."],
  [14, "ERROR_OUTOFMEMORY", "Not enough memory resources are available to complete this operation."],
  [15, "ERROR_INVALID_DRIVE", "The system cannot find the drive specified."],
  [17, "ERROR_NOT_SAME_DEVICE", "The system cannot move the file to a different disk drive."],
  [18, "ERROR_NO_MORE_FILES", "There are no more files."],
  [19, "ERROR_WRITE_PROTECT", "The media is write protected."],
  [21, "ERROR_NOT_READY", "The device is not ready."],
  [23, "ERROR_CRC", "Data error (cyclic redundancy check)."],
  [31, "ERROR_GEN_FAILURE", "A device attached to the system is not functioning."],
  [32, "ERROR_SHARING_VIOLATION", "The process cannot access the file because it is being used by another process."],
  [33, "ERROR_LOCK_VIOLATION", "The process cannot access the file because another process has locked a portion of the file."],
  [38, "ERROR_HANDLE_EOF", "Reached the end of the file."],
  [39, "ERROR_HANDLE_DISK_FULL", "The disk is full."],
  [50, "ERROR_NOT_SUPPORTED", "The request is not supported."],
  [53, "ERROR_BAD_NETPATH", "The network path was not found."],
  [64, "ERROR_NETNAME_DELETED", "The specified network name is no longer available."],
  [67, "ERROR_BAD_NET_NAME", "The network name cannot be found."],
  [80, "ERROR_FILE_EXISTS", "The file exists."],
  [82, "ERROR_CANNOT_MAKE", "The directory or file cannot be created."],
  [86, "ERROR_INVALID_PASSWORD", "The specified network password is not correct."],
  [87, "ERROR_INVALID_PARAMETER", "The parameter is incorrect."],
  [109, "ERROR_BROKEN_PIPE", "The pipe has been ended."],
  [110, "ERROR_OPEN_FAILED", "The system cannot open the device or file specified."],
  [111, "ERROR_BUFFER_OVERFLOW", "The file name is too long."],
  [112, "ERROR_DISK_FULL", "There is not enough space on the disk."],
  [120, "ERROR_CALL_NOT_IMPLEMENTED", "This function is not supported on this system."],
  [122, "ERROR_INSUFFICIENT_BUFFER", "The data area passed to a system call is too small."],
  [123, "ERROR_INVALID_NAME", "The filename, directory name, or volume label syntax is incorrect."],
  [126, "ERROR_MOD_NOT_FOUND", "The specified module could not be found."],
  [127, "ERROR_PROC_NOT_FOUND", "The specified procedure could not be found."],
  [145, "ERROR_DIR_NOT_EMPTY", "The directory is not empty."],
  [161, "ERROR_BAD_PATHNAME", "The specified path is invalid."],
  [170, "ERROR_BUSY", "The requested resource is in use."],
  [183, "ERROR_ALREADY_EXISTS", "Cannot create a file when that file already exists."],
  [193, "ERROR_BAD_EXE_FORMAT", "%1 is not a valid Win32 application."],
  [203, "ERROR_ENVVAR_NOT_FOUND", "The system could not find the environment option that was entered."],
  [206, "ERROR_FILENAME_EXCED_RANGE", "The filename or extension is too long."],
  [216, "ERROR_EXE_MACHINE_TYPE_MISMATCH", "This version of %1 is not compatible with the version of Windows you're running."],
  [225, "ERROR_VIRUS_INFECTED", "Operation did not complete successfully because the file contains a virus or potentially unwanted software."],
  [230, "ERROR_BAD_PIPE", "The pipe state is invalid."],
  [231, "ERROR_PIPE_BUSY", "All pipe instances are busy."],
  [232, "ERROR_NO_DATA", "The pipe is being closed."],
  [233, "ERROR_PIPE_NOT_CONNECTED", "No process is on the other end of the pipe."],
  [234, "ERROR_MORE_DATA", "More data is available."],
  [258, "WAIT_TIMEOUT", "The wait operation timed out."],
  [259, "ERROR_NO_MORE_ITEMS", "No more data is available."],
  [267, "ERROR_DIRECTORY", "The directory name is invalid."],
  [299, "ERROR_PARTIAL_COPY", "Only part of a ReadProcessMemory or WriteProcessMemory request was completed."],
  [317, "ERROR_MR_MID_NOT_FOUND", "The system cannot find message text for this message number."],
  [487, "ERROR_INVALID_ADDRESS", "Attempt to access invalid address."],
  [534, "ERROR_ARITHMETIC_OVERFLOW", "Arithmetic result exceeded 32 bits."],
  [535, "ERROR_PIPE_CONNECTED", "There is a process on other end of the pipe."],
  [740, "ERROR_ELEVATION_REQUIRED", "The requested operation requires elevation."],
  [995, "ERROR_OPERATION_ABORTED", "The I/O operation has been aborted because of either a thread exit or an application request."],
  [996, "ERROR_IO_INCOMPLETE", "Overlapped I/O event is not in a signaled state."],
  [997, "ERROR_IO_PENDING", "Overlapped I/O operation is in progress."],
  [998, "ERROR_NOACCESS", "Invalid access to memory location."],
  [1001, "ERROR_STACK_OVERFLOW", "Recursion too deep; the stack overflowed."],
  [1053, "ERROR_SERVICE_REQUEST_TIMEOUT", "The service did not respond to the start or control request in a timely fashion."],
  [1060, "ERROR_SERVICE_DOES_NOT_EXIST", "The specified service does not exist as an installed service."],
  [1062, "ERROR_SERVICE_NOT_ACTIVE", "The service has not been started."],
  [1068, "ERROR_SERVICE_DEPENDENCY_FAIL", "The dependency service or group failed to start."],
  [1073, "ERROR_SERVICE_EXISTS", "The specified service already exists."],
  [1114, "ERROR_DLL_INIT_FAILED", "A dynamic link library (DLL) initialization routine failed."],
  [1150, "ERROR_OLD_WIN_VERSION", "The specified program requires a newer version of Windows."],
  [1153, "ERROR_APP_WRONG_OS", "The specified program was written for an earlier version of Windows."],
  [1155, "ERROR_NO_ASSOCIATION", "No application is associated with the specified file for this operation."],
  [1168, "ERROR_NOT_FOUND", "Element not found."],
  [1223, "ERROR_CANCELLED", "The operation was canceled by the user."],
  [1219, "ERROR_SESSION_CREDENTIAL_CONFLICT", "Multiple connections to a server or shared resource by the same user, using more than one user name, are not allowed."],
  [1260, "ERROR_ACCESS_DISABLED_BY_POLICY", "This program is blocked by group policy."],
  [1314, "ERROR_PRIVILEGE_NOT_HELD", "A required privilege is not held by the client."],
  [1326, "ERROR_LOGON_FAILURE", "The user name or password is incorrect."],
  [1327, "ERROR_ACCOUNT_RESTRICTION", "Account restrictions are preventing this user from signing in."],
  [1330, "ERROR_PASSWORD_EXPIRED", "The password for this account has expired."],
  [1331, "ERROR_ACCOUNT_DISABLED", "This user can't sign in because this account is currently disabled."],
  [1355, "ERROR_NO_SUCH_DOMAIN", "The specified domain either does not exist or could not be contacted."],
  [1392, "ERROR_FILE_CORRUPT", "The file or directory is corrupted and unreadable."],
  [1400, "ERROR_INVALID_WINDOW_HANDLE", "Invalid window handle."],
  [1450, "ERROR_NO_SYSTEM_RESOURCES", "Insufficient system resources exist to complete the requested service."],
  [1460, "ERROR_TIMEOUT", "This operation returned because the timeout period expired."],
  [1603, "ERROR_INSTALL_FAILURE", "Fatal error during installation."],
  [1618, "ERROR_INSTALL_ALREADY_RUNNING", "Another installation is already in progress."],
  [1638, "ERROR_PRODUCT_VERSION", "Another version of this product is already installed."],
  [1722, "RPC_S_SERVER_UNAVAILABLE", "The RPC server is unavailable."],
  [1726, "RPC_S_CALL_FAILED", "The remote procedure call failed."],
  [1789, "ERROR_TRUSTED_RELATIONSHIP_FAILURE", "The trust relationship between this workstation and the primary domain failed."],
  [1909, "ERROR_ACCOUNT_LOCKED_OUT", "The referenced account is currently locked out and may not be logged on to."],
  [2148, "ERROR_INVALID_SERVICE_ACCOUNT", "Invalid service account."],
  [2250, "ERROR_NOT_CONNECTED", "This network connection does not exist."],
  [3010, "ERROR_SUCCESS_REBOOT_REQUIRED", "The requested operation is successful. Changes will not be effective until the system is rebooted."],
  [4317, "ERROR_INVALID_OPERATION", "The operation identifier is not valid."],
  [4551, "ERROR_SYSTEM_INTEGRITY_POLICY_VIOLATION", "An Application Control policy has blocked this file."],
  [5023, "ERROR_INVALID_STATE", "The group or resource is not in the correct state to perform the requested operation."],
  [6118, "ERROR_NO_BROWSER_SERVERS_FOUND", "The list of servers for this workgroup is not currently available."],
  [10013, "WSAEACCES", "An attempt was made to access a socket in a way forbidden by its access permissions."],
  [10022, "WSAEINVAL", "An invalid argument was supplied."],
  [10035, "WSAEWOULDBLOCK", "A non-blocking socket operation could not be completed immediately."],
  [10048, "WSAEADDRINUSE", "Only one usage of each socket address (protocol/network address/port) is normally permitted."],
  [10049, "WSAEADDRNOTAVAIL", "The requested address is not valid in its context."],
  [10050, "WSAENETDOWN", "A socket operation encountered a dead network."],
  [10051, "WSAENETUNREACH", "A socket operation was attempted to an unreachable network."],
  [10053, "WSAECONNABORTED", "An established connection was aborted by the software in your host machine."],
  [10054, "WSAECONNRESET", "An existing connection was forcibly closed by the remote host."],
  [10057, "WSAENOTCONN", "A request to send or receive data was disallowed because the socket is not connected."],
  [10060, "WSAETIMEDOUT", "A connection attempt failed because the connected party did not properly respond after a period of time."],
  [10061, "WSAECONNREFUSED", "No connection could be made because the target machine actively refused it."],
  [10065, "WSAEHOSTUNREACH", "A socket operation was attempted to an unreachable host."],
  [11001, "WSAHOST_NOT_FOUND", "No such host is known."],
  [11002, "WSATRY_AGAIN", "This is usually a temporary error during hostname resolution."],
  [12002, "ERROR_INTERNET_TIMEOUT", "The operation timed out (WinINet / WinHTTP)."],
  [12007, "ERROR_INTERNET_NAME_NOT_RESOLVED", "The server name could not be resolved."],
  [12029, "ERROR_INTERNET_CANNOT_CONNECT", "The attempt to connect to the server failed."],
  [12175, "ERROR_WINHTTP_SECURE_FAILURE", "One or more errors were found in the TLS certificate sent by the server."],
];

export const HRESULT: WinCode[] = [
  [0x00000000, "S_OK", "Operation successful."],
  [0x00000001, "S_FALSE", "Operation successful but returned no results or a false condition."],
  [0x80004001, "E_NOTIMPL", "Not implemented."],
  [0x80004002, "E_NOINTERFACE", "No such interface supported."],
  [0x80004003, "E_POINTER", "Invalid pointer."],
  [0x80004004, "E_ABORT", "Operation aborted."],
  [0x80004005, "E_FAIL", "Unspecified error."],
  [0x8000FFFF, "E_UNEXPECTED", "Catastrophic failure."],
  [0x80070005, "E_ACCESSDENIED", "General access denied error (HRESULT_FROM_WIN32(ERROR_ACCESS_DENIED))."],
  [0x80070006, "E_HANDLE", "Invalid handle."],
  [0x8007000E, "E_OUTOFMEMORY", "Failed to allocate necessary memory."],
  [0x80070057, "E_INVALIDARG", "One or more arguments are not valid."],
  [0x8000000A, "E_PENDING", "The data necessary to complete this operation is not yet available."],
  [0x80010001, "RPC_E_CALL_REJECTED", "Call was rejected by callee."],
  [0x80010105, "RPC_E_SERVERFAULT", "The server threw an exception."],
  [0x80010106, "RPC_E_CHANGED_MODE", "Cannot change thread mode after it is set."],
  [0x8001010E, "RPC_E_WRONG_THREAD", "The application called an interface that was marshalled for a different thread."],
  [0x80020009, "DISP_E_EXCEPTION", "Exception occurred."],
  [0x8002000E, "DISP_E_BADPARAMCOUNT", "Invalid number of parameters."],
  [0x80040154, "REGDB_E_CLASSNOTREG", "Class not registered."],
  [0x800401F0, "CO_E_NOTINITIALIZED", "CoInitialize has not been called."],
  [0x800401F3, "CO_E_CLASSSTRING", "Invalid class string."],
  [0x80080005, "CO_E_SERVER_EXEC_FAILURE", "Server execution failed."],
  [0x80090016, "NTE_BAD_KEYSET", "Keyset does not exist."],
  [0x8009030C, "SEC_E_LOGON_DENIED", "The logon attempt failed."],
  [0x80090325, "SEC_E_UNTRUSTED_ROOT", "The certificate chain was issued by an authority that is not trusted."],
  [0x80090327, "SEC_E_CERT_UNKNOWN", "An unknown error occurred while processing the certificate."],
  [0x80090328, "SEC_E_CERT_EXPIRED", "The received certificate has expired."],
  [0x80092004, "CRYPT_E_NOT_FOUND", "Cannot find object or property."],
  [0x800B0109, "CERT_E_UNTRUSTEDROOT", "A certificate chain processed, but terminated in a root certificate which is not trusted by the trust provider."],
  [0x800B010F, "CERT_E_CN_NO_MATCH", "The certificate's CN name does not match the passed value."],
  [0x80131500, "COR_E_EXCEPTION", ".NET: base System.Exception."],
  [0x80131509, "COR_E_INVALIDOPERATION", ".NET: InvalidOperationException."],
  [0x80131513, "COR_E_MISSINGMETHOD", ".NET: MissingMethodException."],
  [0x80131522, "COR_E_TYPELOAD", ".NET: TypeLoadException."],
  [0x80131620, "COR_E_IO", ".NET: IOException."],
  [0x80131040, "FUSION_E_REF_DEF_MISMATCH", ".NET: the located assembly's manifest definition does not match the assembly reference."],
  [0x80070002, "HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND)", "The system cannot find the file specified."],
  [0x80070003, "HRESULT_FROM_WIN32(ERROR_PATH_NOT_FOUND)", "The system cannot find the path specified."],
  [0x80070020, "HRESULT_FROM_WIN32(ERROR_SHARING_VIOLATION)", "The file is being used by another process."],
  [0x800700B7, "HRESULT_FROM_WIN32(ERROR_ALREADY_EXISTS)", "Cannot create a file when that file already exists."],
  [0x800704C7, "HRESULT_FROM_WIN32(ERROR_CANCELLED)", "The operation was canceled by the user."],
  [0x80072EE2, "WININET_E_TIMEOUT", "The operation timed out."],
  [0x80072EE7, "WININET_E_NAME_NOT_RESOLVED", "The server name or address could not be resolved."],
  [0x80072EFD, "WININET_E_CANNOT_CONNECT", "A connection with the server could not be established."],
  [0x80072F8F, "WININET_E_DECODING_FAILED", "Content decoding failed. Often a clock or TLS problem during Windows Update."],
  [0x8024402C, "WU_E_PT_WINHTTP_NAME_NOT_RESOLVED", "Windows Update: the proxy or server name could not be resolved."],
  [0x80240034, "WU_E_DOWNLOAD_FAILED", "Windows Update: update failed to download."],
  [0x800F081F, "CBS_E_SOURCE_MISSING", "The source files could not be found (DISM / feature install)."],
  [0x800F0922, "CBS_E_INSTALLERS_FAILED", "Processing advanced installers and generic commands failed."],
  [0xC00D36C4, "MF_E_UNSUPPORTED_BYTESTREAM_TYPE", "Media Foundation: the byte stream type of the given URL is unsupported."],
  [0x887A0005, "DXGI_ERROR_DEVICE_REMOVED", "The GPU device instance has been suspended. Driver crash, update or TDR."],
  [0x887A0006, "DXGI_ERROR_DEVICE_HUNG", "The GPU will not respond to more commands, most likely because of an invalid command."],
  [0x887A0007, "DXGI_ERROR_DEVICE_RESET", "The GPU will not respond to more commands, because of a device reset."],
];

export const NTSTATUS: WinCode[] = [
  [0x00000000, "STATUS_SUCCESS", "The operation completed successfully."],
  [0x00000102, "STATUS_TIMEOUT", "The wait timed out."],
  [0x00000103, "STATUS_PENDING", "The operation that was requested is pending completion."],
  [0x80000002, "STATUS_DATATYPE_MISALIGNMENT", "A datatype misalignment was detected in a load or store instruction."],
  [0x80000003, "STATUS_BREAKPOINT", "A breakpoint has been reached."],
  [0x80000004, "STATUS_SINGLE_STEP", "A single step or trace operation has just been completed."],
  [0x80000005, "STATUS_BUFFER_OVERFLOW", "The data was too large to fit into the specified buffer."],
  [0xC0000001, "STATUS_UNSUCCESSFUL", "The requested operation was unsuccessful."],
  [0xC0000002, "STATUS_NOT_IMPLEMENTED", "The requested operation is not implemented."],
  [0xC0000005, "STATUS_ACCESS_VIOLATION", "The instruction referenced memory that could not be read or written. A null or wild pointer."],
  [0xC0000008, "STATUS_INVALID_HANDLE", "An invalid HANDLE was specified."],
  [0xC000000D, "STATUS_INVALID_PARAMETER", "An invalid parameter was passed to a service or function."],
  [0xC000000F, "STATUS_NO_SUCH_FILE", "The file does not exist."],
  [0xC0000017, "STATUS_NO_MEMORY", "Not enough virtual memory or paging file quota is available."],
  [0xC000001D, "STATUS_ILLEGAL_INSTRUCTION", "An attempt was made to execute an illegal instruction. Often a CPU feature (AVX) the binary needs."],
  [0xC0000022, "STATUS_ACCESS_DENIED", "A process has requested access to an object but has not been granted those access rights."],
  [0xC0000025, "STATUS_NONCONTINUABLE_EXCEPTION", "Windows cannot continue from this exception."],
  [0xC0000034, "STATUS_OBJECT_NAME_NOT_FOUND", "The object name is not found."],
  [0xC000003A, "STATUS_OBJECT_PATH_NOT_FOUND", "The path does not exist."],
  [0xC0000043, "STATUS_SHARING_VIOLATION", "A file cannot be opened because the share access flags are incompatible."],
  [0xC000006A, "STATUS_WRONG_PASSWORD", "The password is incorrect."],
  [0xC000006D, "STATUS_LOGON_FAILURE", "The attempted logon is invalid. Bad user name or password."],
  [0xC0000071, "STATUS_PASSWORD_EXPIRED", "The user account password has expired."],
  [0xC0000072, "STATUS_ACCOUNT_DISABLED", "The referenced account is currently disabled."],
  [0xC000007B, "STATUS_INVALID_IMAGE_FORMAT", "The application was unable to start correctly. Usually a 32/64-bit DLL mismatch."],
  [0xC000008C, "STATUS_ARRAY_BOUNDS_EXCEEDED", "Array bounds exceeded."],
  [0xC000008E, "STATUS_FLOAT_DIVIDE_BY_ZERO", "Floating-point division by zero."],
  [0xC0000094, "STATUS_INTEGER_DIVIDE_BY_ZERO", "Integer division by zero."],
  [0xC0000095, "STATUS_INTEGER_OVERFLOW", "Integer overflow."],
  [0xC0000096, "STATUS_PRIVILEGED_INSTRUCTION", "Privileged instruction."],
  [0xC00000FD, "STATUS_STACK_OVERFLOW", "A new guard page for the stack cannot be created. Usually infinite recursion."],
  [0xC0000135, "STATUS_DLL_NOT_FOUND", "The code execution cannot proceed because a required DLL was not found."],
  [0xC0000139, "STATUS_ENTRYPOINT_NOT_FOUND", "The procedure entry point could not be located in the DLL."],
  [0xC000013A, "STATUS_CONTROL_C_EXIT", "The application terminated as a result of a CTRL+C."],
  [0xC0000142, "STATUS_DLL_INIT_FAILED", "A DLL initialization routine failed."],
  [0xC0000154, "STATUS_UNEXPECTED_IO_ERROR", "An unexpected I/O error occurred."],
  [0xC000017D, "STATUS_INVALID_EA_FLAG", "An invalid extended attribute flag was found."],
  [0xC0000194, "STATUS_POSSIBLE_DEADLOCK", "Possible deadlock condition."],
  [0xC0000221, "STATUS_IMAGE_CHECKSUM_MISMATCH", "The image file checksum is invalid."],
  [0xC0000006, "STATUS_IN_PAGE_ERROR", "The required data was not placed into memory because of an I/O error."],
  [0xC0000374, "STATUS_HEAP_CORRUPTION", "A heap has been corrupted. Usually a double free or buffer overrun."],
  [0xC0000409, "STATUS_STACK_BUFFER_OVERRUN", "A stack buffer overrun was detected, or a fail-fast exception (__fastfail, abort())."],
  [0xC0000417, "STATUS_INVALID_CRUNTIME_PARAMETER", "An invalid parameter was passed to a C runtime function."],
  [0xC0000420, "STATUS_ASSERTION_FAILURE", "An assertion failure has occurred."],
  [0xC0000428, "STATUS_INVALID_IMAGE_HASH", "The hash for the image cannot be found in the system catalogs. Code integrity or signing problem."],
  [0xC0000602, "STATUS_FAIL_FAST_EXCEPTION", "A fail fast exception occurred."],
  [0xC000041D, "STATUS_FATAL_USER_CALLBACK_EXCEPTION", "An unhandled exception was encountered during a user callback."],
  [0xE0434352, "CLR exception (0xE0434352)", "An unhandled .NET exception (the CLR's SEH code 'CCR'). Look in the Application event log for the managed exception."],
  [0xE06D7363, "C++ exception (0xE06D7363)", "An unhandled C++ exception (MSVC SEH code '.msc')."],
  [0x40010005, "DBG_CONTROL_C", "Debugger received CTRL+C."],
];

export const FACILITY: Record<number, string> = {
  0: "FACILITY_NULL", 1: "FACILITY_RPC", 2: "FACILITY_DISPATCH", 3: "FACILITY_STORAGE", 4: "FACILITY_ITF", 7: "FACILITY_WIN32", 8: "FACILITY_WINDOWS", 9: "FACILITY_SECURITY", 10: "FACILITY_CONTROL", 11: "FACILITY_CERT", 12: "FACILITY_INTERNET", 13: "FACILITY_MEDIASERVER", 14: "FACILITY_MSMQ", 15: "FACILITY_SETUPAPI", 16: "FACILITY_SCARD", 17: "FACILITY_COMPLUS", 18: "FACILITY_AAF", 19: "FACILITY_URT (.NET)", 20: "FACILITY_ACS", 21: "FACILITY_DPLAY", 22: "FACILITY_UMI", 23: "FACILITY_SXS", 24: "FACILITY_WINDOWS_CE", 25: "FACILITY_HTTP", 26: "FACILITY_USERMODE_COMMONLOG", 31: "FACILITY_USERMODE_FILTER_MANAGER", 32: "FACILITY_BACKGROUNDCOPY", 33: "FACILITY_CONFIGURATION", 34: "FACILITY_STATE_MANAGEMENT", 35: "FACILITY_METADIRECTORY", 36: "FACILITY_WINDOWSUPDATE", 37: "FACILITY_DIRECTORYSERVICE", 38: "FACILITY_GRAPHICS", 39: "FACILITY_SHELL", 40: "FACILITY_TPM_SERVICES", 41: "FACILITY_TPM_SOFTWARE", 48: "FACILITY_PLA", 49: "FACILITY_FVE (BitLocker)", 50: "FACILITY_FWP", 51: "FACILITY_WINRM", 52: "FACILITY_NDIS", 53: "FACILITY_USERMODE_HYPERVISOR", 54: "FACILITY_CMI", 55: "FACILITY_USERMODE_VIRTUALIZATION", 56: "FACILITY_USERMODE_VOLMGR", 57: "FACILITY_BCD", 58: "FACILITY_USERMODE_VHD", 60: "FACILITY_SDIAG", 61: "FACILITY_WEBSERVICES", 80: "FACILITY_WINDOWS_DEFENDER", 81: "FACILITY_OPC", 0x879: "FACILITY_D3D10", 0x87a: "FACILITY_DXGI", 0x87b: "FACILITY_DXGI_DDI", 0x87c: "FACILITY_D3D11", 0x898: "FACILITY_DWRITE", 0x899: "FACILITY_D2D",
};

export const hex8 = (n: number) => `0x${(n >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;

export type WinHit = { family: "Win32" | "HRESULT" | "NTSTATUS"; value: number; name: string; meaning: string; derived?: string };

export type Decoded = { severity: number; customer: boolean; facility: number; facilityName?: string; code: number; ntSeverity: string };

/** Split a 32-bit value into HRESULT / NTSTATUS fields. */
export function decode(v: number): Decoded {
  const u = v >>> 0;
  const sev2 = u >>> 30;
  return {
    severity: u >>> 31,
    customer: ((u >>> 29) & 1) === 1,
    facility: (u >>> 16) & 0x7ff,
    facilityName: FACILITY[(u >>> 16) & 0x7ff],
    code: u & 0xffff,
    ntSeverity: ["Success", "Informational", "Warning", "Error"][sev2],
  };
}

const W = new Map(WIN32.map((x) => [x[0], x]));
const H = new Map(HRESULT.map((x) => [x[0] >>> 0, x]));
const N = new Map(NTSTATUS.map((x) => [x[0] >>> 0, x]));
const BY_NAME = new Map<string, [WinHit["family"], WinCode]>();
for (const [fam, tbl] of [["Win32", WIN32], ["HRESULT", HRESULT], ["NTSTATUS", NTSTATUS]] as [WinHit["family"], WinCode[]][]) for (const x of tbl) if (!BY_NAME.has(x[1])) BY_NAME.set(x[1], [fam, x]);

/** Parse one token into an unsigned 32-bit value, or null. Accepts 0x hex, bare 8-digit hex, decimal and negative decimal. */
export function parseValue(tk: string): number | null {
  if (/^0x[0-9a-f]{1,8}$/i.test(tk)) return Number.parseInt(tk.slice(2), 16) >>> 0;
  if (/^[0-9a-f]{8}$/i.test(tk) && /[a-f]/i.test(tk)) return Number.parseInt(tk, 16) >>> 0;
  if (/^-?\d+$/.test(tk)) {
    const n = Number(tk);
    if (n < -2147483648 || n > 0xffffffff) return null;
    return n >>> 0;
  }
  return null;
}

export function lookupValue(v: number): WinHit[] {
  const out: WinHit[] = [];
  const w = W.get(v);
  if (w) out.push({ family: "Win32", value: v, name: w[1], meaning: w[2] });
  const h = H.get(v);
  if (h) out.push({ family: "HRESULT", value: v, name: h[1], meaning: h[2] });
  const n = N.get(v);
  if (n && !h) out.push({ family: "NTSTATUS", value: v, name: n[1], meaning: n[2] });
  else if (n && h && n[1] !== h[1]) out.push({ family: "NTSTATUS", value: v, name: n[1], meaning: n[2] });
  const d = decode(v);
  // HRESULT_FROM_WIN32: 0x8007xxxx
  if (!h && (v & 0xffff0000) >>> 0 === 0x80070000) {
    const ww = W.get(d.code);
    out.push({ family: "HRESULT", value: v, name: ww ? `HRESULT_FROM_WIN32(${ww[1]})` : `HRESULT_FROM_WIN32(${d.code})`, meaning: ww ? ww[2] : "", derived: "win32" });
  }
  // HRESULT_FROM_NT: NTSTATUS with the N bit (0x10000000) set
  if (((v >>> 28) & 1) === 1 && !h) {
    const nn = N.get((v & ~0x10000000) >>> 0);
    if (nn) out.push({ family: "HRESULT", value: v, name: `HRESULT_FROM_NT(${nn[1]})`, meaning: nn[2], derived: "nt" });
  }
  // Windows Sockets / WinInet in an HRESULT wrapper
  return out;
}

export function winHits(q: string): WinHit[] {
  const out: WinHit[] = [];
  const key = (x: WinHit) => `${x.family}:${x.value}:${x.name}`;
  const seen = new Set<string>();
  const push = (x: WinHit) => {
    if (!seen.has(key(x))) {
      seen.add(key(x));
      out.push(x);
    }
  };
  for (const tk of q.match(/0x[0-9a-f]+|\b[0-9a-f]{8}\b|-?\d+|[A-Z][A-Z0-9_]{3,}(?:\([A-Z0-9_]+\))?/gi) ?? []) {
    const v = parseValue(tk);
    if (v !== null) {
      const hits = lookupValue(v);
      if (hits.length) hits.forEach(push);
      else push({ family: v > 0xffff ? "HRESULT" : "Win32", value: v, name: "", meaning: "", derived: "unknown" });
      continue;
    }
    const byName = BY_NAME.get(tk.toUpperCase());
    if (byName) push({ family: byName[0], value: byName[1][0] >>> 0, name: byName[1][1], meaning: byName[1][2] });
    else {
      const up = tk.toUpperCase();
      for (const [name, [fam, x]] of BY_NAME) if (name.includes(up) && up.length >= 5) push({ family: fam, value: x[0] >>> 0, name, meaning: x[2] });
    }
  }
  return out;
}
