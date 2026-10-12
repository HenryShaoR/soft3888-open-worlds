interface UserAvatarProps {
  username?: string | null;
  userId?: number | string | null;
}

export function UserAvatar({ username, userId }: UserAvatarProps) {
  const initial = username ? username.charAt(0).toUpperCase() : userId ? String(userId) : "?";

  return (
    <span
      role="img"
      aria-label={`${username || "User"} avatar`}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#4e89ff]/50 bg-gradient-to-tr from-[#254ea3] to-[#3b72de] text-sm font-bold text-white shadow-inner"
    >
      {initial}
    </span>
  );
}
