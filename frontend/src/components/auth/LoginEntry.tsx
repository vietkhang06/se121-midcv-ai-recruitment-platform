'use client';

import { Suspense, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import HomePage from '@/app/page';
import { useAuth } from '@/context/AuthContext';
import { destinationForRole, internalPath, hasProfileLink } from '@/lib/navigationIntent';

function LoginContent({ recruiter = false }: { recruiter?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const { authState, user, openAuthModal, isAuthModalOpen } = useAuth();
  const launched = useRef(false);
  const wasOpen = useRef(false);
  const target = internalPath(params.get('next'))
    ?? (recruiter || ['hr', 'recruiter'].includes(params.get('role') || '') ? '/recruiter' : '/candidate');

  useEffect(() => {
    if (authState === 'INITIALIZING') return;
    if (user) {
      if (launched.current) return;
      launched.current = true;
      if (user.role === 'CANDIDATE' && params.get('oauth_error') && hasProfileLink(user.id)) {
        const provider = JSON.parse(sessionStorage.getItem('midcv:pending-profile-link') || '{}').provider;
        const feedback = new URLSearchParams({linkError:'1', reason:params.get('oauth_error') || ''});
        if (['google','github','linkedin'].includes(provider)) feedback.set('provider',provider);
        router.replace(`/candidate/profile?${feedback}`);
      } else router.replace(destinationForRole(user.role, target));
      return;
    }
    if (!launched.current) {
      launched.current = true;
      openAuthModal('LOGIN', { type: 'NAVIGATE', target });
    }
  }, [authState, user, target, params, openAuthModal, router]);

  useEffect(() => {
    if (isAuthModalOpen) wasOpen.current = true;
    else if (wasOpen.current && !user) router.replace('/');
  }, [isAuthModalOpen, user, router]);

  return <HomePage />;
}

export default function LoginEntry({ recruiter = false }: { recruiter?: boolean }) {
  return <Suspense fallback={null}><LoginContent recruiter={recruiter} /></Suspense>;
}
