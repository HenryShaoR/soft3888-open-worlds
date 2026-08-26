import { History, RefreshCw } from "lucide-react";
import { Badge } from "../UI/Badge";
import { Button } from "../UI/Button";

export interface VersionTabHeaderProps {
  title: string;
  subtitle: string;
  versionCount: number;
  onRefresh: () => void;
}

export function VersionTabHeader({
  title,
  subtitle,
  versionCount,
  onRefresh,
}: VersionTabHeaderProps) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#0c1017]/80 p-6 backdrop-blur-xl shadow-xl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#8d74ff]/20 to-[#54d8e4]/20 border border-[#8d74ff]/30 text-[#8d74ff] shadow-[0_0_20px_rgba(141,116,255,0.15)]">
            <History className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-bold text-white tracking-tight">{title}</h2>
              <Badge variant="purple" size="sm">
                {versionCount} {versionCount === 1 ? "Version" : "Versions"} Recorded
              </Badge>
            </div>
            <p className="text-xs text-[#9c99ad] mt-0.5">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-stretch sm:self-auto justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            title="Refresh version timeline"
          >
            Refresh
          </Button>
        </div>
      </div>
    </div>
  );
}
