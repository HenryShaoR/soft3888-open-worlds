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
    <div className={`border-t border-white/[0.08] bg-dark-950/80 backdrop-blur-md ${className}`}>
      <div className="mx-auto max-w-7xl 2xl:max-w-screen-2xl px-6 lg:px-10 flex overflow-x-auto custom-scrollbar gap-2 sm:gap-4 py-2">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                isActive
                  ? "bg-brand-primary/20 text-brand-300 border border-brand-primary/40 shadow-brand-glow/20"
                  : "text-text-muted hover:bg-white/[0.04] hover:text-white border border-transparent"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span
                  className={`rounded-full px-2 py-0.5 text-2xs font-bold ${
                    isActive
                      ? "bg-brand-primary/30 text-brand-200"
                      : "bg-white/10 text-text-muted"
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
