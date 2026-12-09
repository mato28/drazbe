'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

export function SignOutButton({
  iconOnly = false,
  className,
}: {
  iconOnly?: boolean;
  /** Plain text button styled by the caller (account side nav). */
  className?: string;
}) {
  const router = useRouter();
  const signOut = () =>
    void authClient.signOut().then(() => {
      router.replace('/');
      router.refresh();
    });
  if (className) {
    return (
      <button type="button" onClick={signOut} className={className}>
        Odjava
      </button>
    );
  }
  if (iconOnly) {
    return (
      <Button variant="ghost" size="icon" onClick={signOut} aria-label="Odjava" title="Odjava">
        <LogOut aria-hidden />
      </Button>
    );
  }
  return (
    <Button variant="outline" size="sm" onClick={signOut}>
      <LogOut aria-hidden />
      Odjava
    </Button>
  );
}
