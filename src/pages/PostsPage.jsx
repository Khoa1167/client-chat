import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import IconRail from '../components/Chat/IconRail';
import ProfileModal from '../components/Profile/ProfileModal';
import Button from '../components/common/Button';
import { Plus, Search, Users, MessageCircle, ArrowLeft } from '../components/icons';
import PostCard from '../components/Posts/PostCard';
import PostComposer from '../components/Posts/PostComposer';
import { Avatar, AuthorLink, ListStatus, nameOf } from '../components/Posts/PostShared';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../hooks/useSocket';
import usePostCursor from '../hooks/usePostCursor';
import { listPosts, getPost, getPostProfile, resolvePosts } from '../api/posts.api';
import { getFriends } from '../api/friends.api';

const cache = new Map();
const views = { feed: 'Bảng tin', public: 'Khám phá', saved: 'Bài viết đã lưu', hidden: 'Bài viết đã ẩn' };

function Feed({ user, author, params, scrollRef }) {
  const view = author ? 'author' : params.get('view') || 'feed';
  const query = params.get('q') || '';
  const cacheKey = `${user._id}:${author || view}:${query}`;
  const [initial] = useState(() => cache.get(cacheKey) || null);
  const fetchPage = useCallback(cursor => listPosts({ view, author, q: query, cursor }), [view, author, query]);
  const list = usePostCursor(fetchPage, initial);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(null);
  const [compose, setCompose] = useState(false);
  const [profileRetry, setProfileRetry] = useState(0);
  const [revision, setRevision] = useState(0);
  const [hasUpdates, setHasUpdates] = useState(false);
  const { on, isConnected } = useSocket();
  const latest = useRef({ list, initial });
  useEffect(() => { latest.current = { list, initial }; });
  useEffect(() => {
    const node = scrollRef.current;
    if (initial) node.scrollTop = initial.scroll;
    return () => {
      const current = latest.current.list;
      cache.set(cacheKey, { items: current.items, cursor: current.cursor, scroll: node.scrollTop });
      if (cache.size > 10) cache.delete(cache.keys().next().value);
    };
  }, [cacheKey, initial, scrollRef]);
  useEffect(() => {
    if (!author) return;
    let active = true;
    getPostProfile(author).then(row => { if (active) { setProfile(row); setProfileError(null); } }).catch(err => { if (active) setProfileError(err); });
    return () => { active = false; };
  }, [author, profileRetry]);
  useEffect(() => {
    let active = true, timer, refreshVersion = 0;
    const refresh = async () => {
      const requestVersion = ++refreshVersion;
      const current = latest.current.list;
      if (!current.items.length) { current.reload(); return; }
      try {
        const chunks = [];
        for (let offset = 0; offset < current.items.length; offset += 100) {
          const ids = current.items.slice(offset, offset + 100).map(p => p._id);
          chunks.push(await resolvePosts(ids, { view, author, q: query }));
        }
        if (!active || requestVersion !== refreshVersion) return;
        const rows = chunks.flat();
        const requested = new Set(current.items.map(p => p._id));
        const updated = new Map(rows.map(p => [p._id, p]));
        current.setItems(previous => previous
          .map(p => requested.has(p._id) ? updated.get(p._id) : p)
          .filter(p => p && (view === 'hidden' ? p.hidden : view === 'saved' ? p.saved : !p.hidden)));
        setRevision(v => v + 1);
      } catch { if (active && requestVersion === refreshVersion) current.reload(); }
    };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(refresh, 350); };
    const off = on('posts:changed', () => { setHasUpdates(true); schedule(); });
    const permissionOffs = ['friend:request_accepted', 'friend:unfriended', 'friend:blocked', 'friend:unblocked', 'user:blocked'].map(event => on(event, schedule));
    const onVisible = () => { if (document.visibilityState === 'visible') schedule(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', schedule);
    window.addEventListener('user:block_changed', schedule);
    const interval = setInterval(schedule, 30000);
    if (initial || isConnected) schedule();
    return () => { active = false; clearTimeout(timer); clearInterval(interval); off(); permissionOffs.forEach(fn => fn()); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', schedule); window.removeEventListener('user:block_changed', schedule); };
  }, [on, isConnected, view, initial, author, query]);
  const created = post => { if (view === 'feed' || (view === 'author' && author === user._id)) list.setItems(previous => [post, ...previous.filter(p => p._id !== post._id)]); else list.reload(); setCompose(false); };
  return <div className="space-y-5">
    {author && <><ListStatus loading={!profile && !profileError} error={profileError} onRetry={() => setProfileRetry(v => v + 1)} />{profile && <section className="overflow-hidden rounded-2xl border border-base-300 bg-base-100"><div className="h-32 bg-base-300 sm:h-44">{profile.cover && <img src={profile.cover} alt="Ảnh bìa" className="h-full w-full object-cover" />}</div><div className="flex items-end gap-4 px-5 pb-5"><div className="-mt-8 rounded-full border-4 border-base-100"><Avatar user={profile} size="h-20 w-20" /></div><div className="min-w-0 pt-3"><h1 className="truncate text-xl font-bold">{nameOf(profile)}</h1><p className="mt-1 text-sm text-base-content/60">Bài viết được chia sẻ với bạn</p></div></div></section>}</>}
    {(!author || author === user._id) && <section className="rounded-2xl border border-base-300 bg-base-100 p-4 sm:p-5"><div className="flex items-center gap-3"><Avatar user={user} /><button onClick={() => setCompose(true)} className="flex-1 rounded-full bg-base-200 px-4 py-3 text-left text-sm text-base-content/60 transition-colors hover:bg-base-300">{nameOf(user)}, bạn đang nghĩ gì?</button></div><div className="mt-4 flex items-center justify-between border-t border-base-300 pt-3"><span className="text-xs text-base-content/60">Chia sẻ khoảnh khắc với mọi người</span><Button size="sm" onClick={() => setCompose(true)}><Plus className="h-4 w-4" /> Tạo bài viết</Button></div></section>}
    <div className="flex items-center justify-between gap-3"><h1 className="text-lg font-bold">{author ? 'Bài viết' : views[view] || 'Bảng tin'}{query && <span className="ml-2 text-sm font-normal text-base-content/60">“{query}”</span>}</h1><Button size="sm" disabled={list.loading} onClick={() => { list.reload(); setHasUpdates(false); }}>Làm mới</Button></div>
    {hasUpdates && <Button className="w-full border-primary/30 text-primary" onClick={() => { list.reload(); setHasUpdates(false); scrollRef.current.scrollTop = 0; }}>Có cập nhật mới · Tải lại bảng tin</Button>}
    <ListStatus loading={list.loading && !list.items.length} error={list.error} onRetry={list.reload} empty={!list.items.length}>{view === 'saved' ? 'Các bài bạn lưu sẽ xuất hiện ở đây.' : view === 'hidden' ? 'Bạn chưa ẩn bài viết nào.' : query ? 'Không tìm thấy bài viết phù hợp.' : 'Chưa có bài viết. Hãy chia sẻ bài đầu tiên hoặc khám phá bài công khai.'}</ListStatus>
    {list.items.map(post => <PostCard key={post._id} post={post} revision={revision} onChanged={next => list.setItems(previous => previous.map(p => p._id === next._id ? next : p))} onRemoved={id => list.setItems(previous => previous.filter(p => p._id !== id))} onCreated={created} />)}
    {list.cursor && <Button className="w-full" disabled={list.loading} onClick={list.more}>{list.loading ? 'Đang tải...' : 'Xem thêm bài viết'}</Button>}
    {compose && <PostComposer onClose={() => setCompose(false)} onSaved={created} />}
  </div>;
}

function PostDetail({ id, focusId }) {
  const [post, setPost] = useState(null);
  const [error, setError] = useState(null);
  const [revision, setRevision] = useState(0);
  const { on, isConnected } = useSocket();
  const navigate = useNavigate();
  const request = useRef(0);
  const load = useCallback(async () => {
    const token = ++request.current;
    try {
      const row = await getPost(id);
      if (token !== request.current) return;
      setPost(row); setError(null); setRevision(v => v + 1);
    } catch (err) {
      if (token !== request.current) return;
      setError(err);
      if (err.response?.status === 404) setPost(null);
    }
  }, [id]);
  useEffect(() => {
    let timer;
    const schedule = () => { clearTimeout(timer); timer = setTimeout(load, 250); };
    schedule();
    const off = on('posts:changed', schedule);
    const visible = () => { if (document.visibilityState === 'visible') schedule(); };
    document.addEventListener('visibilitychange', visible);
    const interval = setInterval(schedule, 30000);
    return () => { clearTimeout(timer); clearInterval(interval); off(); document.removeEventListener('visibilitychange', visible); };
  }, [load, on, isConnected]);
  return <div className="space-y-4"><Button size="sm" onClick={() => window.history.state?.idx > 0 ? navigate(-1) : navigate('/posts')}><ArrowLeft className="h-4 w-4" /> Quay lại</Button><ListStatus loading={!post && !error} error={error} onRetry={load} />{post && <PostCard post={post} detail focusId={focusId} revision={revision} onChanged={setPost} onRemoved={() => navigate('/posts')} onCreated={load} />}</div>;
}

export default function PostsPage() {
  const { user } = useAuth();
  const { id, author } = useParams();
  const [params, setParams] = useSearchParams();
  const routeQuery = params.get('q') || '';
  const [searchDraft, setSearchDraft] = useState(null);
  const query = searchDraft?.routeQuery === routeQuery ? searchDraft.value : routeQuery;
  const setQuery = value => setSearchDraft({ routeQuery, value });
  const [showProfile, setShowProfile] = useState(false);
  const [friends, setFriends] = useState([]);
  const [friendError, setFriendError] = useState(null);
  const navigate = useNavigate();
  const scrollRef = useRef(null);
  useEffect(() => { if (id) scrollRef.current.scrollTop = 0; }, [id]);
  useEffect(() => { let active = true; getFriends().then(rows => { if (active) setFriends(rows); }).catch(err => { if (active) setFriendError(err); }); return () => { active = false; }; }, []);
  const search = event => { event.preventDefault(); if (id) navigate(`/posts?q=${encodeURIComponent(query)}`); else setParams(previous => { if (query.trim()) previous.set('q', query.trim()); else previous.delete('q'); return previous; }); };
  return <div className="flex h-[100dvh] w-full overflow-hidden bg-base-200 text-base-content">
    <IconRail view="posts" onSelectChat={() => navigate('/')} onSelectFriends={() => navigate('/', { state: { view: 'friends' } })} onOpenProfile={() => setShowProfile(true)} />
    <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
      <header className="z-10 flex shrink-0 items-center justify-between gap-4 border-b border-base-300 bg-base-100 px-4 py-3 sm:px-6"><Link to="/posts" className="shrink-0 text-lg font-bold tracking-tight">Bài viết</Link><form onSubmit={search} className="flex w-full max-w-md items-center gap-1 rounded-full bg-base-200 px-3"><Search className="h-4 w-4 shrink-0 text-base-content/50" /><input aria-label="Tìm kiếm bài viết" className="input input-ghost h-10 w-full min-w-0 bg-transparent px-2 text-sm focus:outline-none" placeholder="Tìm bài viết..." maxLength={200} value={query} onChange={e => setQuery(e.target.value)} /><button type="submit" className="sr-only">Tìm kiếm</button></form><Link to={`/posts/user/${user._id}`} aria-label="Bài viết của tôi" className="hidden sm:block"><Avatar user={user} size="h-9 w-9" /></Link></header>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1440px] items-start gap-5 px-3 py-4 sm:px-5 lg:gap-8 lg:py-6">
          <aside className="sticky top-6 hidden w-52 shrink-0 lg:block"><nav aria-label="Điều hướng bài viết" className="space-y-1">{Object.entries(views).map(([key, label]) => <Link key={key} to={key === 'feed' ? '/posts' : `/posts?view=${key}`} className={`block rounded-xl px-4 py-3 text-sm font-medium ${!author && !id && (params.get('view') || 'feed') === key ? 'bg-primary/10 text-primary' : 'hover:bg-base-300'}`}>{label}</Link>)}<Link to={`/posts/user/${user._id}`} className="mt-3 flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium hover:bg-base-300"><Avatar user={user} size="h-8 w-8" /> Bài viết của tôi</Link></nav><p className="mt-6 px-4 text-xs leading-relaxed text-base-content/50">Bạn chọn người có thể xem cho từng bài viết.</p></aside>
          <main className="mx-auto w-full min-w-0 max-w-[680px] flex-1">
            <nav aria-label="Bộ lọc bảng tin" className="mb-4 flex gap-1 overflow-x-auto lg:hidden">{Object.entries(views).map(([key, label]) => <Link key={key} to={key === 'feed' ? '/posts' : `/posts?view=${key}`} className={`whitespace-nowrap rounded-full px-3 py-2 text-sm ${!id && !author && (params.get('view') || 'feed') === key ? 'bg-primary text-primary-content' : 'bg-base-100 hover:bg-base-300'}`}>{label}</Link>)}<Link to={`/posts/user/${user._id}`} className="whitespace-nowrap rounded-full bg-base-100 px-3 py-2 text-sm">Của tôi</Link></nav>
            {id ? <PostDetail key={id} id={id} focusId={params.get('comment')} /> : <Feed key={`${user._id}:${author || ''}:${params}`} {...{ user, author, params, scrollRef }} />}
          </main>
          <aside className="sticky top-6 hidden w-56 shrink-0 xl:block"><div className="mb-4 flex items-center gap-2 text-sm font-semibold text-base-content/60"><Users className="h-4 w-4" /> Bạn bè</div>{friendError ? <p className="text-xs text-base-content/60">Chưa tải được danh sách. <Link className="text-primary underline" to="/" state={{ view: 'friends' }}>Mở bạn bè</Link></p> : friends.length ? <ul className="max-h-[65dvh] space-y-3 overflow-y-auto">{friends.map(friend => { const person = friend.sender?._id === user._id ? friend.receiver : friend.sender; return person && <li key={person._id}><AuthorLink user={person} /></li>; })}</ul> : <p className="text-sm text-base-content/50">Kết bạn để theo dõi những chia sẻ mới.</p>}<Link to="/" className="mt-6 flex items-center gap-2 text-sm text-base-content/60"><MessageCircle className="h-4 w-4" /> Mở cuộc trò chuyện</Link></aside>
        </div>
      </div>
    </div>
    {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
  </div>;
}
