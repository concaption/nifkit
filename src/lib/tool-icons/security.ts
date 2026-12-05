// Icon per tool in the "security" pack. Owned by whoever owns the pack. Names: grep "^export const" src/components/icons/icons.generated.ts
// Brand logos (Instagram, XLogo, Youtube, ...) only for tools that target that platform.
import type { ToolIconMap } from "./types";

const icons: ToolIconMap = {
  "password-generator": "KeyRound",
  "passphrase-generator": "Passkey",
  "encrypt-text": "Lock",
  "decrypt-text": "Unlock",
  "jwt-inspect": "BadgeCheck",
  "exif-remover": "ToolSecExifRemove",
  "exif-viewer": "ToolSecExifView",
  "text-redactor": "ToolSecRedact",
  "random-base64": "Code2",
  "random-hex": "Hash",
  "pin-generator": "Grid3X3",
};

export default icons;
