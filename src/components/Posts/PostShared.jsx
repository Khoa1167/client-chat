/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import { HugeiconsIcon } from '@hugeicons/react';
import { AngryIcon, CryingIcon, HandHeartIcon, InLoveIcon, LaughingIcon, SurpriseIcon, ThumbsUpIcon } from '@hugeicons/core-free-icons';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { X } from '../icons';

export const AUDIENCES = { public: 'Công khai', friends: 'Bạn bè', private: 'Chỉ mình tôi' };
export const REACTIONS = { like: 'Thích', love: 'Yêu thích', care: 'Thương thương', haha: 'Haha', wow: 'Wow', sad: 'Buồn', angry: 'Phẫn nộ' };
// Icon + màu từng cảm xúc (cùng bộ hugeicons với thả cảm xúc tin nhắn)
export const REACTION_ICONS = {
  like: { icon: ThumbsUpIcon, color: 'text-primary' },
  love: { icon: InLoveIcon, color: 'text-rose-500' },
  care: { icon: HandHeartIcon, color: 'text-pink-500' },
  haha: { icon: LaughingIcon, color: 'text-amber-500' },
  wow: { icon: SurpriseIcon, color: 'text-amber-500' },
  sad: { icon: CryingIcon, color: 'text-sky-500' },
  angry: { icon: AngryIcon, color: 'text-orange-600' },
};
export function ReactionIcon({ kind, size = 18 }) {
  const item = REACTION_ICONS[kind];
  return item ? <HugeiconsIcon icon={item.icon} size={size} strokeWidth={1.8} aria-hidden="true" /> : null;
}
export const errorText = error => error?.response?.data?.message || error?.message || 'Không thể hoàn tất thao tác. Hãy thử lại.';
export const postLink = id => new URL(`/posts/${id}`, import.meta.env.VITE_PUBLIC_APP_URL || window.location.origin).href;
export const nameOf = user => user?.nickname || user?.username || 'Người dùng';
export const relativeTime = date => formatDistanceToNow(new Date(date), { addSuffix: true, locale: vi });
export function Avatar({ user, size = 'w-10 h-10' }) {
  return <span className={`${size} inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-base-300 font-semibold text-base-content`}>
    {user?.avatar ? <img className="h-full w-full object-cover" src={user.avatar} alt="" /> : nameOf(user).slice(0, 1).toUpperCase()}
  </span>;
}
export function AuthorLink({ user, children }) {
  return <Link className="inline-flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-primary" to={`/posts/user/${user._id}`}>{children || <><Avatar user={user} /><span className="truncate font-semibold hover:underline">{nameOf(user)}</span></>}</Link>;
}
export function PostDialog({ title, onClose, children, wide = false }) {
  const content = useRef(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement;
    const node = content.current;
    const focusable = () => [...node.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]')].filter(el => el.getClientRects().length);
    focusable()[0]?.focus();
    const key = event => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab') return;
      const elements = focusable(), first = elements[0], last = elements.at(-1);
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    node.addEventListener('keydown', key);
    return () => { node.removeEventListener('keydown', key); previous?.focus(); };
  }, []);
  return <Modal onClose={onClose} boxClassName={`p-0 w-[calc(100%-1rem)] ${wide ? 'max-w-3xl' : 'max-w-xl'} bg-base-100 border border-base-300 rounded-2xl`}>
    <section ref={content} role="dialog" aria-modal="true" aria-label={title} className="max-h-[85dvh] overflow-y-auto">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-base-300 bg-base-100 p-4"><h2 className="text-lg font-bold">{title}</h2><Button circle size="sm" onClick={onClose} aria-label="Đóng"><X className="h-4 w-4" /></Button></header>
      {children}
    </section>
  </Modal>;
}
export function ListStatus({ loading, error, empty, onRetry, children }) {
  if (error) return <div role="alert" className="p-5 text-center"><p className="mb-3 text-sm text-error">{errorText(error)}</p><Button size="sm" onClick={onRetry}>Thử lại</Button></div>;
  if (loading) return <div role="status" className="flex justify-center p-8"><span className="loading loading-spinner loading-sm" /><span className="sr-only">Đang tải</span></div>;
  return empty ? <p className="p-8 text-center text-sm text-base-content/60">{children || 'Chưa có nội dung.'}</p> : null;
}
