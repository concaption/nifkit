// Icon per tool in the "files" pack. Owned by whoever owns the pack. Names: grep "^export const" src/components/icons/icons.generated.ts
// Brand logos (Instagram, XLogo, Youtube, ...) only for tools that target that platform.
import type { ToolIconMap } from "./types";

const icons: ToolIconMap = {
  "zip-tool": "ArchiveRestore",
  "zip-create": "ToolFilesZipCreate",
  "encrypt-file": "Lock",
  "decrypt-file": "Unlock",
  "batch-images": "ToolFilesImageStack",
  "batch-rename": "LabelEdit",
  "file-type-detector": "ToolFilesFileType",
  "file-inspector": "Fingerprint",
  "duplicate-files": "CopyCheck",
  "file-compare": "ToolFilesFileDiff",
  "zip-browser": "Archive",
  "file-size-analyzer": "PieChart",
  "folder-inspector": "FolderOpen",
  "contact-sheet": "LayoutGrid",
};

export default icons;
