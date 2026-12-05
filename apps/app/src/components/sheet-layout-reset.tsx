'use client';

import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Puts a sheet's columns back as they were before the person changed them. Shown only once they
 * have a layout of their own, so there is something to put back.
 */
export function ResetLayoutButton({
  layout,
}: {
  layout: { own: boolean; reset: () => Promise<void> };
}) {
  if (!layout.own) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => void layout.reset()}
      title="Put the columns back as they were before you changed them"
    >
      <RotateCcw aria-hidden /> Reset layout
    </Button>
  );
}
