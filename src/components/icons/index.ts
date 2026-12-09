// FoxReach icons. Import every UI icon from here, never from lucide-react
// (scripts/check-icon-imports.mjs fails the lint otherwise).
export * from './icons.generated'
export * from './extra'
export { createIcon } from './create-icon'
export { solidOf } from './solid'
export type { IconComponent, IconGlyph, IconProps, SolidGlyph } from './create-icon'
// Names the call sites already use for the component and props types.
export type { IconComponent as LucideIcon, IconProps as LucideProps } from './create-icon'

// Company logos, as each company publishes them (not part of the drawn set).
export { Github, Instagram, Linkedin, Slack, XLogo, Youtube, Facebook, Tiktok, Pinterest, Threads, Bluesky, Reddit, Whatsapp, Telegram, Snapchat, Twitch, Mastodon, Tumblr, Discord, Vimeo, Spotify, OpenaiLogo, AnthropicLogo, GeminiLogo, GroqLogo, MistralLogo, DeepseekLogo, XaiLogo, PerplexityLogo, OpenrouterLogo, OllamaLogo, LmstudioLogo } from './brands'
export * from './tool-glyphs'
