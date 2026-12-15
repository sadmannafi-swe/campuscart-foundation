import { Facebook, Globe, Instagram, Linkedin, Music2, Twitter, Youtube } from "lucide-react";
import type { SocialPlatform } from "@shared/siteContact";

const ICONS: Record<SocialPlatform, typeof Globe> = {
  facebook: Facebook,
  instagram: Instagram,
  youtube: Youtube,
  linkedin: Linkedin,
  tiktok: Music2,
  x: Twitter,
  other: Globe,
};

/** The icon of a social platform ("other": a globe). */
export function SocialIcon({
  platform,
  className,
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  const Icon = ICONS[platform] ?? Globe;
  return <Icon className={className} aria-hidden="true" />;
}
