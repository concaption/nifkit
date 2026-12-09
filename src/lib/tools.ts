import pdf from "./registry/pdf";
import pdf_2 from "./registry/pdf-2";
import pdf_3 from "./registry/pdf-3";
import image from "./registry/image";
import image_2 from "./registry/image-2";
import ocr from "./registry/ocr";
import data from "./registry/data";
import developer from "./registry/developer";
import developer_2 from "./registry/developer-2";
import developer_3 from "./registry/developer-3";
import compilers from "./registry/compilers";
import text from "./registry/text";
import security from "./registry/security";
import utilities from "./registry/utilities";
import utilities_2 from "./registry/utilities-2";
import focus from "./registry/focus";
import design from "./registry/design";
import business from "./registry/business";
import files from "./registry/files";
import media from "./registry/media";
import social from "./registry/social";
import creator from "./registry/creator";
import devdocs from "./registry/devdocs";
import editors from "./registry/editors";
import image_3 from "./registry/image-3";
import media_2 from "./registry/media-2";
import subtitles from "./registry/subtitles";
import docs from "./registry/docs";
import pdf_4 from "./registry/pdf-4";
import ai_writing from "./registry/ai-writing";
import converters_2 from "./registry/converters-2";
import math_2 from "./registry/math-2";
import health from "./registry/health";
import finance from "./registry/finance";
import design_2 from "./registry/design-2";
import data_4 from "./registry/data-4";
import social_2 from "./registry/social-2";
import business_2 from "./registry/business-2";
import random from "./registry/random";
import security_3 from "./registry/security-3";
import mockups from "./registry/mockups";
import outreach_2 from "./registry/outreach-2";
import outreach from "./registry/outreach";
import islamic from "./registry/islamic";
import study from "./registry/study";
import typing from "./registry/typing";
import dev_format from "./registry/dev-format";
import dev_validate from "./registry/dev-validate";
import data_2 from "./registry/data-2";
import data_3 from "./registry/data-3";
import codegen from "./registry/codegen";
import encode_pack from "./registry/encode";
import devops from "./registry/devops";
import text_2 from "./registry/text-2";
import explain from "./registry/explain";
import frontend from "./registry/frontend";
import files_2 from "./registry/files-2";
import database from "./registry/database";
import security_2 from "./registry/security-2";
import debug from "./registry/debug";
import utilities_3 from "./registry/utilities-3";
import network from "./registry/network";
import eng_systems from "./registry/eng-systems";
import eng_civil_industrial from "./registry/eng-civil-industrial";
import pdf_5 from "./registry/pdf-5";
import latex from "./registry/latex";
import network_2 from "./registry/network-2";
import pdf_6 from "./registry/pdf-6";
import math_science from "./registry/math-science";
import text_3 from "./registry/text-3";
import random_2 from "./registry/random-2";
import media_device from "./registry/media-device";
import web_dev_3 from "./registry/web-dev-3";
import hashes_crypto from "./registry/hashes-crypto";
import home_life from "./registry/home-life";
import image_4 from "./registry/image-4";
import finance_2 from "./registry/finance-2";
import eng_electrical from "./registry/eng-electrical";
import eng_structures from "./registry/eng-structures";
import eng_thermofluids from "./registry/eng-thermofluids";
import eng_math from "./registry/eng-math";
import eng_computer from "./registry/eng-computer";
import eng_reference from "./registry/eng-reference";
import eng_control_signals from "./registry/eng-control-signals";
import life_sc from "./registry/life-sc";
import vision_sc from "./registry/vision-sc";
import party_sc from "./registry/party-sc";
import games_sc from "./registry/games-sc";
import arcade_sc from "./registry/arcade-sc";
import kit_audio from "./registry/kit-audio";
import kit_calc from "./registry/kit-calc";
import kit_sim from "./registry/kit-sim";
import kit_3d from "./registry/kit-3d";
import kit_diagram from "./registry/kit-diagram";
import kit_canvas from "./registry/kit-canvas";
import kit_math from "./registry/kit-math";
import kit_docs from "./registry/kit-docs";
import kit_ai_image from "./registry/kit-ai-image";
import kit_cad from "./registry/kit-cad";
import kit_cad_landings from "./registry/kit-cad-landings";
import sky_calendar from "./registry/sky-calendar";
import christian from "./registry/christian";
import jewish from "./registry/jewish";
import hindu from "./registry/hindu";
import hindu_2 from "./registry/hindu-2";
import east_asian from "./registry/east-asian";
import buddhist from "./registry/buddhist";
import sikh from "./registry/sikh";
import islamic_2 from "./registry/islamic-2";
import faith_misc from "./registry/faith-misc";
import hyp_gap from "./registry/hyp-gap";
import hyp_gap_media from "./registry/hyp-gap-media";
import tk_productivity from "./registry/tk-productivity";
import tk_image from "./registry/tk-image";
import tk_video from "./registry/tk-video";
import quran from "./registry/quran";
import tk_seo from "./registry/tk-seo";
import tk_ai from "./registry/tk-ai";
import tk_ai_dev from "./registry/tk-ai-dev";
import tk_ai_data from "./registry/tk-ai-data";
import tk_ai_pdf from "./registry/tk-ai-pdf";
import tk_ai_image from "./registry/tk-ai-image";
import tk_dev from "./registry/tk-dev";
import tk_dev_text from "./registry/tk-dev-text";
import tk_dev_design from "./registry/tk-dev-design";
import tk_dev_security from "./registry/tk-dev-security";

import tk_math from "./registry/tk-math";
import tk_study from "./registry/tk-study";
import tk_dates from "./registry/tk-dates";
import tk_kitchen from "./registry/tk-kitchen";
import tk_finance from "./registry/tk-finance";
import tk_saas from "./registry/tk-saas";
import tk_social from "./registry/tk-social";
import tk_byok_biz from "./registry/tk-byok-biz";
import tk_byok_dev from "./registry/tk-byok-dev";
import tk_byok_image from "./registry/tk-byok-image";
import tk_byok from "./registry/tk-byok";
import tk_rc_life from "./registry/tk-rc-life";
import tk_rc_life_text from "./registry/tk-rc-life-text";
import tk_rc_life_design from "./registry/tk-rc-life-design";
import tk_rc_life_media from "./registry/tk-rc-life-media";
import tk_rc_life_dev from "./registry/tk-rc-life-dev";
import tk_rc_life_business from "./registry/tk-rc-life-business";
import tk_rc_dev from "./registry/tk-rc-dev";
import tk_rc_util from "./registry/tk-rc-util";
import tk_rc_text from "./registry/tk-rc-text";
export const CATEGORIES = ["pdf", "image", "data", "developer", "text", "security", "utilities", "design", "business", "editors", "files", "media", "social", "engineering", "faith"] as const;
export type Category = (typeof CATEGORIES)[number];

// A pack is one registry file + one strings folder (src/messages/tools/<pack>/), owned by one builder.
// Several packs can feed one category; display order = pack order, then file order.
export const PACKS: { pack: string; category: Category; tools: string[] }[] = [
  { pack: "pdf", category: "pdf", tools: pdf },
  { pack: "pdf-3", category: "pdf", tools: pdf_3 },
  { pack: "pdf-2", category: "pdf", tools: pdf_2 },
  { pack: "image", category: "image", tools: image },
  { pack: "image-2", category: "image", tools: image_2 },
  { pack: "ocr", category: "image", tools: ocr },
  { pack: "data", category: "data", tools: data },
  { pack: "developer", category: "developer", tools: developer },
  { pack: "developer-2", category: "developer", tools: developer_2 },
  { pack: "developer-3", category: "developer", tools: developer_3 },
  { pack: "compilers", category: "developer", tools: compilers },
  { pack: "devdocs", category: "developer", tools: devdocs },
  { pack: "text", category: "text", tools: text },
  { pack: "security", category: "security", tools: security },
  { pack: "utilities", category: "utilities", tools: utilities },
  { pack: "focus", category: "utilities", tools: focus },
  { pack: "islamic", category: "faith", tools: islamic },
  { pack: "study", category: "utilities", tools: study },
  { pack: "typing", category: "utilities", tools: typing },
  { pack: "utilities-2", category: "utilities", tools: utilities_2 },
  { pack: "design", category: "design", tools: design },
  { pack: "business", category: "business", tools: business },
  { pack: "outreach", category: "business", tools: outreach },
  { pack: "outreach-2", category: "business", tools: outreach_2 },
  { pack: "editors", category: "editors", tools: editors },
  { pack: "latex", category: "editors", tools: latex },
  { pack: "files", category: "files", tools: files },
  { pack: "media", category: "media", tools: media },
  { pack: "social", category: "social", tools: social },
  { pack: "creator", category: "social", tools: creator },
  { pack: "image-3", category: "image", tools: image_3 },
  { pack: "media-2", category: "media", tools: media_2 },
  { pack: "subtitles", category: "media", tools: subtitles },
  { pack: "docs", category: "files", tools: docs },
  { pack: "pdf-4", category: "pdf", tools: pdf_4 },
  { pack: "ai-writing", category: "text", tools: ai_writing },
  { pack: "converters-2", category: "utilities", tools: converters_2 },
  { pack: "math-2", category: "utilities", tools: math_2 },
  { pack: "health", category: "utilities", tools: health },
  { pack: "finance", category: "business", tools: finance },
  { pack: "design-2", category: "design", tools: design_2 },
  { pack: "data-4", category: "data", tools: data_4 },
  { pack: "social-2", category: "social", tools: social_2 },
  { pack: "business-2", category: "business", tools: business_2 },
  { pack: "random", category: "utilities", tools: random },
  { pack: "security-3", category: "security", tools: security_3 },
  { pack: "mockups", category: "design", tools: mockups },
  { pack: "dev-format", category: "developer", tools: dev_format },
  { pack: "dev-validate", category: "developer", tools: dev_validate },
  { pack: "data-2", category: "data", tools: data_2 },
  { pack: "data-3", category: "data", tools: data_3 },
  { pack: "codegen", category: "developer", tools: codegen },
  { pack: "encode", category: "developer", tools: encode_pack },
  { pack: "devops", category: "developer", tools: devops },
  { pack: "text-2", category: "text", tools: text_2 },
  { pack: "explain", category: "developer", tools: explain },
  { pack: "frontend", category: "design", tools: frontend },
  { pack: "files-2", category: "files", tools: files_2 },
  { pack: "database", category: "data", tools: database },
  { pack: "security-2", category: "security", tools: security_2 },
  { pack: "debug", category: "developer", tools: debug },
  { pack: "utilities-3", category: "utilities", tools: utilities_3 },
  { pack: "network", category: "developer", tools: network },
  { pack: "eng-systems", category: "engineering", tools: eng_systems },
  { pack: "eng-civil-industrial", category: "engineering", tools: eng_civil_industrial },
  { pack: "pdf-5", category: "pdf", tools: pdf_5 },
  { pack: "eng-electrical", category: "engineering", tools: eng_electrical },
  { pack: "eng-structures", category: "engineering", tools: eng_structures },
  { pack: "eng-thermofluids", category: "engineering", tools: eng_thermofluids },
  { pack: "eng-math", category: "engineering", tools: eng_math },
  { pack: "eng-control-signals", category: "engineering", tools: eng_control_signals },
  { pack: "eng-computer", category: "engineering", tools: eng_computer },
  { pack: "eng-reference", category: "engineering", tools: eng_reference },
  { pack: "finance-2", category: "business", tools: finance_2 },
  { pack: "image-4", category: "image", tools: image_4 },
  { pack: "home-life", category: "utilities", tools: home_life },
  { pack: "hashes-crypto", category: "security", tools: hashes_crypto },
  { pack: "web-dev-3", category: "developer", tools: web_dev_3 },
  { pack: "media-device", category: "media", tools: media_device },
  { pack: "random-2", category: "utilities", tools: random_2 },
  { pack: "text-3", category: "text", tools: text_3 },
  { pack: "math-science", category: "utilities", tools: math_science },
  { pack: "pdf-6", category: "pdf", tools: pdf_6 },
  { pack: "network-2", category: "developer", tools: network_2 },
  { pack: "life-sc", category: "utilities", tools: life_sc },
  { pack: "vision-sc", category: "image", tools: vision_sc },
  { pack: "party-sc", category: "utilities", tools: party_sc },
  { pack: "games-sc", category: "utilities", tools: games_sc },
  { pack: "arcade-sc", category: "utilities", tools: arcade_sc },
  { pack: "kit-audio", category: "media", tools: kit_audio },
  { pack: "kit-calc", category: "utilities", tools: kit_calc },
  { pack: "kit-sim", category: "utilities", tools: kit_sim },
  { pack: "kit-3d", category: "design", tools: kit_3d },
  { pack: "kit-diagram", category: "data", tools: kit_diagram },
  { pack: "kit-canvas", category: "design", tools: kit_canvas },
  { pack: "kit-math", category: "utilities", tools: kit_math },
  { pack: "kit-docs", category: "pdf", tools: kit_docs },
  { pack: "kit-ai-image", category: "image", tools: kit_ai_image },
  { pack: "kit-cad", category: "editors", tools: kit_cad },
  { pack: "kit-cad-landings", category: "design", tools: kit_cad_landings },
  { pack: "sky-calendar", category: "utilities", tools: sky_calendar },
  { pack: "christian", category: "faith", tools: christian },
  { pack: "jewish", category: "faith", tools: jewish },
  { pack: "hindu", category: "faith", tools: hindu },
  { pack: "hindu-2", category: "faith", tools: hindu_2 },
  { pack: "east-asian", category: "faith", tools: east_asian },
  { pack: "buddhist", category: "faith", tools: buddhist },
  { pack: "sikh", category: "faith", tools: sikh },
  { pack: "islamic-2", category: "faith", tools: islamic_2 },
  { pack: "faith-misc", category: "faith", tools: faith_misc },
  { pack: "quran", category: "faith", tools: quran },
  { pack: "tk-seo", category: "developer", tools: tk_seo },
  { pack: "tk-ai", category: "text", tools: tk_ai },
  { pack: "tk-ai-dev", category: "developer", tools: tk_ai_dev },
  { pack: "tk-ai-data", category: "data", tools: tk_ai_data },
  { pack: "tk-ai-pdf", category: "pdf", tools: tk_ai_pdf },
  { pack: "tk-ai-image", category: "image", tools: tk_ai_image },
  { pack: "tk-dev", category: "data", tools: tk_dev },
  { pack: "tk-dev-text", category: "text", tools: tk_dev_text },
  { pack: "tk-dev-design", category: "design", tools: tk_dev_design },
  { pack: "tk-dev-security", category: "security", tools: tk_dev_security },
  { pack: "hyp-gap", category: "pdf", tools: hyp_gap },
  { pack: "hyp-gap-media", category: "media", tools: hyp_gap_media },
  { pack: "tk-productivity", category: "utilities", tools: tk_productivity },
  { pack: "tk-image", category: "image", tools: tk_image },
  { pack: "tk-video", category: "media", tools: tk_video },
  { pack: "tk-math", category: "utilities", tools: tk_math },
  { pack: "tk-study", category: "utilities", tools: tk_study },
  { pack: "tk-dates", category: "utilities", tools: tk_dates },
  { pack: "tk-kitchen", category: "utilities", tools: tk_kitchen },
  { pack: "tk-finance", category: "business", tools: tk_finance },
  { pack: "tk-saas", category: "business", tools: tk_saas },
  { pack: "tk-social", category: "social", tools: tk_social },
  { pack: "tk-byok-biz", category: "business", tools: tk_byok_biz },
  { pack: "tk-byok-dev", category: "developer", tools: tk_byok_dev },
  { pack: "tk-byok-image", category: "image", tools: tk_byok_image },
  { pack: "tk-byok", category: "text", tools: tk_byok },
  { pack: "tk-rc-life", category: "utilities", tools: tk_rc_life },
  { pack: "tk-rc-life-text", category: "text", tools: tk_rc_life_text },
  { pack: "tk-rc-life-design", category: "design", tools: tk_rc_life_design },
  { pack: "tk-rc-life-media", category: "media", tools: tk_rc_life_media },
  { pack: "tk-rc-life-dev", category: "developer", tools: tk_rc_life_dev },
  { pack: "tk-rc-life-business", category: "business", tools: tk_rc_life_business },
  { pack: "tk-rc-dev", category: "developer", tools: tk_rc_dev },
  { pack: "tk-rc-util", category: "utilities", tools: tk_rc_util },
  { pack: "tk-rc-text", category: "text", tools: tk_rc_text },
];

export const TOOLS: { slug: string; category: Category; pack: string }[] = PACKS.flatMap((p) => p.tools.map((slug) => ({ slug, category: p.category, pack: p.pack })));

export const toolBySlug = (slug: string) => TOOLS.find((t) => t.slug === slug);
export const toolsIn = (c: Category) => TOOLS.filter((t) => t.category === c);
