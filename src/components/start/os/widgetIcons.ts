// Icon per built-in Start widget (gallery previews and the layout editor).
import { Activity, BarChart, Bookmark, CalendarClock, Clock, FileText, Globe, Headphones, History, Layers, LayoutGrid, ListChecks, Quote, Radio, Repeat, Search, Star, StickyNote, Target, Timer } from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import type { BaseWidgetId } from "@/lib/start";

export const WIDGET_ICON: Record<BaseWidgetId, IconComponent> = {
  clock: Clock,
  search: Search,
  onething: Target,
  pomodoro: Timer,
  sounds: Headphones,
  stats: BarChart,
  worldclocks: Globe,
  countdowns: CalendarClock,
  shortcuts: Bookmark,
  favourites: Star,
  recent: History,
  note: StickyNote,
  todo: ListChecks,
  quote: Quote,
  breathing: Activity,
  habits: Repeat,
  flashcards: Layers,
  news: FileText,
  radio: Radio,
  dock: LayoutGrid,
};
