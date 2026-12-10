import React, { useEffect, useState } from 'react'

interface UserAvatarProps {
  src?: string | null
  name?: string | null
  className?: string
  fallbackClassName?: string
  initialsLength?: 1 | 2
}

function getInitials(name?: string | null, length: 1 | 2 = 2): string {
  const trimmed = name?.trim()
  if (!trimmed) return 'U'
  if (length === 1) return trimmed.slice(0, 1).toUpperCase()
  const parts = trimmed.split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  src,
  name,
  className = 'w-6 h-6',
  fallbackClassName = 'bg-indigo-600 text-white text-[10px] font-semibold',
  initialsLength = 2,
}) => {
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    setHasError(false)
  }, [src])

  if (src && !hasError) {
    return (
      <img
        src={src}
        alt={name || 'Avatar'}
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
        className={`${className} rounded-full object-cover`}
      />
    )
  }

  return (
    <div
      title={name || undefined}
      className={`${className} ${fallbackClassName} rounded-full flex items-center justify-center shrink-0 select-none`}
    >
      {getInitials(name, initialsLength)}
    </div>
  )
}
