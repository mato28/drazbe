'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

export function SignOutButton({ iconOnly = false }: { iconOnly?: boolean }) {
  const router = useRouter();
  const signOut = () =>
    void authClient.signOut().then(() => {
      router.replace('/');
      router.refresh();
    });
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
