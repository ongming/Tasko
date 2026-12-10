import React from 'react'
import { useDroppable } from '@dnd-kit/core'

export interface BacklogDroppableContainerProps {
  id: string
  isActiveSprint?: boolean
  children: React.ReactNode
}

export const BacklogDroppableContainer: React.FC<BacklogDroppableContainerProps> = ({
  id,
  isActiveSprint = false,
  children,
}) => {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: {
      type: 'Container',
      containerId: id,
    },
  })

  return (
    <div
      ref={setNodeRef}
      className={`bg-white rounded-lg border transition-colors overflow-hidden ${
        isOver
          ? 'border-indigo-400 ring-2 ring-indigo-100'
          : isActiveSprint
            ? 'border-indigo-200'
            : 'border-slate-200'
      }`}
    >
      {children}
    </div>
  )
}

export default BacklogDroppableContainer
