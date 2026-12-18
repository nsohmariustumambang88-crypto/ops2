'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/*
  Live chat through Chatwoot. People answer from Chatwoot's inbox or its phone app.

  The Chatwoot script loads only when it is needed: when a visitor presses the button, or on page
  load for a browser that has chatted before (Chatwoot's `cw_conversation` cookie), so replies
  reach them. A visitor who never presses it downloads nothing from Chatwoot.

  The website token is public by design (Chatwoot's own snippet prints it on every page). It is
  not the account's API key.
*/
const CHATWOOT_BASE_URL = 'https://app.chatwoot.com';
const CHATWOOT_WEBSITE_TOKEN = 'cFX56DjxiQP9ymyx2KLt4auV';

const CARD_AFTER_MS = 25_000;
const CARD_QUIET_MS = 3 * 24 * 60 * 60 * 1000;
/** localStorage: when the message card was last closed (ms). */
const CARD_CLOSED_KEY = 'ops-chat-card-closed';
/** sessionStorage: the card has shown this visit. */
const CARD_SHOWN_KEY = 'ops-chat-card-shown';

type ChatwootApi = { toggle: (state?: 'open' | 'close') => void };

declare global {
  interface Window {
    $chatwoot?: ChatwootApi;
    chatwootSDK?: { run: (options: { websiteToken: string; baseUrl: string }) => void };
    chatwootSettings?: Record<string, unknown>;
  }
}

function hasChatted(): boolean {
  return typeof document !== 'undefined' && /(?:^|;\s*)cw_conversation=/.test(document.cookie);
}

/* Private windows throw on storage. A card that cannot remember is better than one that throws. */
function readStore(store: 'localStorage' | 'sessionStorage', key: string): string | null {
  try {
    return window[store].getItem(key);
  } catch {
    return null;
  }
}
function writeStore(store: 'localStorage' | 'sessionStorage', key: string, value: string) {
  try {
    window[store].setItem(key, value);
  } catch {
    /* Cannot remember. */
  }
}

function cardAllowed(): boolean {
  if (hasChatted() || readStore('sessionStorage', CARD_SHOWN_KEY)) return false;
  const closedAt = Number(readStore('localStorage', CARD_CLOSED_KEY));
  return !(closedAt && Date.now() - closedAt < CARD_QUIET_MS);
}

export default function LiveChat() {
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const [unread, setUnread] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const openWhenReady = useRef(false);

  const load = useCallback(() => {
    if (document.getElementById('chatwoot-sdk')) return;
    setState('loading');
    window.chatwootSettings = {
      hideMessageBubble: true,
      position: 'right',
      type: 'standard',
      darkMode: 'light',
    };
    const script = document.createElement('script');
    script.id = 'chatwoot-sdk';
    script.src = `${CHATWOOT_BASE_URL}/packs/js/sdk.js`;
    script.async = true;
    script.onload = () => window.chatwootSDK?.run({ websiteToken: CHATWOOT_WEBSITE_TOKEN, baseUrl: CHATWOOT_BASE_URL });
    script.onerror = () => {
      script.remove();
      setState('failed');
    };
    document.body.appendChild(script);
  }, []);

  useEffect(() => {
    const onReady = () => {
      setState('ready');
      if (openWhenReady.current) {
        openWhenReady.current = false;
        window.$chatwoot?.toggle('open');
      }
    };
    /* A reply while the window is closed shows a dot on the button until it is pressed. */
    const onMessage = () => setUnread(true);
    window.addEventListener('chatwoot:ready', onReady);
    window.addEventListener('chatwoot:on-message', onMessage);
    if (window.$chatwoot) setState('ready');
    else if (hasChatted()) load();
    return () => {
      window.removeEventListener('chatwoot:ready', onReady);
      window.removeEventListener('chatwoot:on-message', onMessage);
    };
  }, [load]);

  /* The message card: a short invitation after 25 seconds, once per visit, not after a close. */
  useEffect(() => {
    if (!cardAllowed()) return;
    const timer = window.setTimeout(() => {
      if (!cardAllowed()) return;
      writeStore('sessionStorage', CARD_SHOWN_KEY, '1');
      setCardOpen(true);
    }, CARD_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const press = () => {
    setUnread(false);
    setCardOpen(false);
    if (window.$chatwoot && state === 'ready') {
      window.$chatwoot.toggle();
      return;
    }
    openWhenReady.current = true;
    if (state !== 'loading') load();
  };

  const closeCard = () => {
    setCardOpen(false);
    writeStore('localStorage', CARD_CLOSED_KEY, String(Date.now()));
  };

  /* Chatwoot cannot load (blocked or down): point the visitor at the contact page instead. */
  if (state === 'failed') {
    return (
      <a
        href='/contact'
        className='fixed bottom-4 right-4 z-40 rounded-full bg-primary px-5 py-3 text-[14px] font-bold text-white shadow-lg hover:underline'
      >
        Contact us
      </a>
    );
  }

  return (
    <div className='fixed bottom-4 right-4 z-40 md:bottom-6 md:right-6'>
      {cardOpen && (
        <div
          role='dialog'
          aria-label='Message from OPS Logistics'
          onKeyDown={(e) => { if (e.key === 'Escape') closeCard(); }}
          className='absolute bottom-full right-0 mb-3 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-border bg-white p-4 shadow-xl'
        >
          <div className='flex items-start gap-3'>
            <img src='/images/logo/logo.webp' alt='' className='h-9 w-auto shrink-0' />
            <div className='min-w-0 flex-1'>
              <p className='text-[14px] font-bold text-navy'>OPS Logistics</p>
              <p className='mt-1 text-[14px] leading-snug text-text-secondary'>
                Questions about a shipment, a quote or delivery? Message us.
              </p>
            </div>
            <button type='button' onClick={closeCard} aria-label='Close message' className='-mr-2 -mt-2 flex h-8 w-8 shrink-0 items-center justify-center text-text-muted hover:text-navy'>
              &times;
            </button>
          </div>
          <button type='button' onClick={press} className='mt-3 h-10 w-full rounded bg-primary text-[14px] font-bold text-white hover:bg-primary-dark'>
            Reply
          </button>
        </div>
      )}
      <button
        type='button'
        onClick={press}
        aria-label='Chat with us'
        title='Chat with us'
        aria-busy={state === 'loading'}
        className='relative flex h-14 w-14 items-center justify-center rounded-full bg-primary shadow-lg transition hover:bg-primary-dark'
      >
        <svg viewBox='0 0 24 24' fill='none' stroke='white' strokeWidth={1.8} className={`h-6 w-6 ${state === 'loading' ? 'opacity-60' : ''}`} aria-hidden='true'>
          <path d='M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z' strokeLinejoin='round' />
        </svg>
        {(unread || cardOpen) && (
          <span className='absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full border-2 border-white bg-navy px-1 text-[11px] font-bold leading-none text-white'>
            1<span className='sr-only'> new message</span>
          </span>
        )}
      </button>
    </div>
  );
}
