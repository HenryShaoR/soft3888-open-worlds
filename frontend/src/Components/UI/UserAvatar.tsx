interface UserAvatarProps {
  username?: string | null;
  userId?: number | string | null;
  className?: string;
}

export function UserAvatar({ username, userId, className = "h-10 w-10" }: UserAvatarProps) {
  const initial = username ? username.charAt(0).toUpperCase() : userId ? String(userId) : "?";

  return (
    <span
      role="img"
      aria-label={`${username || "User"} avatar`}
      className={`flex shrink-0 items-center justify-center rounded-full border border-avatar-400/50 bg-gradient-to-tr from-avatar-800 to-avatar-600 text-sm font-bold text-white shadow-inner ${className}`}
    >
      {initial}
    </span>
  );
}
