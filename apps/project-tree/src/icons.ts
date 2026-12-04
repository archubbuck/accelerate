import {
  LucideBookOpen, LucideBraces, LucideBug, LucideCalendar, LucideClipboardList,
  LucideDatabase, LucideFileText, LucideFlag, LucideGlobe, LucideLayers, LucideLightbulb,
  LucideListTodo, LucideMegaphone, LucidePalette, LucideRocket, LucideShield,
  LucideStar, LucideTarget, LucideUsers, LucideWrench,
} from '@lucide/angular';

export const TYPE_ICONS = {
  Milestone: LucideFlag,
  Epic: LucideLayers,
  Task: LucideListTodo,
  Bug: LucideBug,
  'Book open': LucideBookOpen,
  Code: LucideBraces,
  Calendar: LucideCalendar,
  Clipboard: LucideClipboardList,
  Database: LucideDatabase,
  Document: LucideFileText,
  Globe: LucideGlobe,
  Lightbulb: LucideLightbulb,
  Megaphone: LucideMegaphone,
  Palette: LucidePalette,
  Rocket: LucideRocket,
  Shield: LucideShield,
  Star: LucideStar,
  Target: LucideTarget,
  Users: LucideUsers,
  Wrench: LucideWrench,
};

export type TypeIcon = keyof typeof TYPE_ICONS;
