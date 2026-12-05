// Merges every pack's icon map. Add a pack here when you add a registry file.
import type { ToolIconMap } from "./types";
import p_business from "./business";
import p_creator from "./creator";
import p_devdocs from "./devdocs";
import p_data from "./data";
import p_design from "./design";
import p_developer from "./developer";
import p_developer_2 from "./developer-2";
import p_developer_3 from "./developer-3";
import p_editors from "./editors";
import p_files from "./files";
import p_image from "./image";
import p_islamic from "./islamic";
import p_image_2 from "./image-2";
import p_media from "./media";
import p_pdf from "./pdf";
import p_pdf_2 from "./pdf-2";
import p_pdf_3 from "./pdf-3";
import p_security from "./security";
import p_social from "./social";
import p_text from "./text";
import p_utilities from "./utilities";
import p_utilities_2 from "./utilities-2";

export const TOOL_ICONS: ToolIconMap = { ...p_business, ...p_creator, ...p_devdocs, ...p_data, ...p_design, ...p_developer, ...p_developer_2, ...p_developer_3, ...p_editors, ...p_files, ...p_image, ...p_image_2, ...p_islamic, ...p_media, ...p_pdf, ...p_pdf_2, ...p_pdf_3, ...p_security, ...p_social, ...p_text, ...p_utilities, ...p_utilities_2 };
