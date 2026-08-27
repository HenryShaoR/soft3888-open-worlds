import { User, MapPin, Shield, Gem, Calendar, Sparkles, Layers } from "lucide-react";
import { normaliseEntityType } from "./entityConstants";

export interface EntityTypeIconProps {
  type: string;
  className?: string;
}

export function EntityTypeIcon({ type, className = "h-3.5 w-3.5" }: EntityTypeIconProps) {
  const norm = normaliseEntityType(type);
  switch (norm) {
    case "character":
      return <User className={className} />;
    case "location":
      return <MapPin className={className} />;
    case "faction":
      return <Shield className={className} />;
    case "item":
      return <Gem className={className} />;
    case "event":
      return <Calendar className={className} />;
    case "concept":
      return <Sparkles className={className} />;
    default:
      return <Layers className={className} />;
  }
}

export default EntityTypeIcon;
