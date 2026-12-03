import { useEffect, useRef, useState } from 'react';

export default function useElementVisibility() {
  const ref = useRef(null);
  // Không có IntersectionObserver thì coi như luôn thấy.
  const [visible, setVisible] = useState(() => !('IntersectionObserver' in window));

  useEffect(() => {
    const target = ref.current;
    if (!target || !('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '200px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return [ref, visible];
}
