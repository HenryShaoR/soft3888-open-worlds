import { Search, X } from "lucide-react";
import type { ChangeEvent } from "react";

type SearchBarProps = {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
};

export default function SearchBar({ searchTerm, setSearchTerm }: SearchBarProps) {
  return (
    <label className="relative block sm:w-72">
      <span className="sr-only">Search these worlds</span>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747987]" />
      <input
        value={searchTerm}
        onChange={(event: ChangeEvent<HTMLInputElement>) => setSearchTerm(event.target.value)}
        placeholder="Search worlds, genres, tags…"
        className="w-full rounded-xl border border-white/[0.09] bg-white/[0.035] py-2.5 pl-10 pr-9 text-sm text-[#ececf2] outline-none placeholder:text-[#707583] transition focus:border-[#8d74ff]/50 focus:bg-white/[0.055] focus:ring-2 focus:ring-[#8d74ff]/15"
      />
      {searchTerm && (
        <button
          type="button"
          onClick={() => setSearchTerm("")}
          aria-label="Clear search"
          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747987] transition hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </label>
  );
}