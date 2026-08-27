import type { ReactNode } from "react";

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: ReactNode;
  count?: number;
}

export interface DetailPageTabBarProps<T extends string = string> {
  tabs: TabItem<T>[];
  activeTab: T;
  onChangeTab: (tabId: T) => void;
  className?: string;
}

export function DetailPageTabBar<T extends string = string>({
  tabs,
  activeTab,
  onChangeTab,
  className = "",
}: DetailPageTabBarProps<T>) {
  return (
    <div className={`border-t border-white/[0.08] bg-[#07090e]/80 backdrop-blur-md ${className}`}>
      <div className="mx-auto max-w-[1500px] px-6 lg:px-10 flex overflow-x-auto custom-scrollbar gap-2 sm:gap-4 py-2">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                isActive
                  ? "bg-[#8d74ff]/20 text-[#cbb8ff] border border-[#8d74ff]/40 shadow-[0_2px_12px_rgba(141,116,255,0.2)]"
                  : "text-[#8c909f] hover:bg-white/[0.04] hover:text-white border border-transparent"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isActive
                      ? "bg-[#8d74ff]/30 text-[#e6dcff]"
                      : "bg-white/10 text-[#8c909f]"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
