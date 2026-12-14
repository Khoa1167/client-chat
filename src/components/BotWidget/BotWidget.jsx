import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useNavigate } from 'react-router-dom';
import { getAiSettings } from '../../api/ai.api';
import { useAuth } from '../../context/AuthContext';
import useDraggableWidget from '../../hooks/useDraggableWidget';
import useBotProfile from '../../hooks/bot/useBotProfile';
import useWidgetSize from '../../hooks/bot/useWidgetSize';
import { setAiMode } from '../../utils/assistant/aiModeGate';
import { isMobileViewport } from '../../utils/widgetSize';
import Button from '../common/Button';
import Modal from '../common/Modal';
import BotAvatar from './BotAvatar';
import BotChatPanel from './BotChatPanel';

const BUBBLE_SIZE = 72;
// Điện thoại: nâng bong bóng lên trên thanh điều hướng dưới và ô soạn tin.
const MOBILE_BUBBLE_INSET = 140;

export default function BotWidget() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { assistantName, modelUrl, enabled, voiceURI } = useBotProfile(user._id);
  const [isOpen, setIsOpen] = useState(false);
  const [aiSettings, setAiSettings] = useState(null);
  const [isChecking, setIsChecking] = useState(false);
  const [showSetupPrompt, setShowSetupPrompt] = useState(false);
  useEffect(() => {
    if (!showSetupPrompt) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setShowSetupPrompt(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [showSetupPrompt]);
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const updateViewport = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);
  // Điện thoại: mở là toàn màn hình. Desktop: kích thước do người dùng kéo, được nhớ theo tài khoản.
  const mobile = isMobileViewport(viewport.width, Capacitor.getPlatform());
  const fullscreen = isOpen && mobile;
  const { size, startResize, resizing } = useWidgetSize(user._id, viewport);
  const widthLimit = !isOpen ? BUBBLE_SIZE : fullscreen ? viewport.width : size.w;
  const heightLimit = !isOpen ? BUBBLE_SIZE : fullscreen ? viewport.height : size.h;
  const handleOpen = async () => {
    if (isOpen || isChecking) return;
    setIsChecking(true);
    try {
      const result = await getAiSettings();
      setAiMode(result.settings.mode, result.settings.voiceConsent);
      if (!result.settings.mode) {
        setAiSettings(null);
        setShowSetupPrompt(true);
        return;
      }
      setAiSettings(result.settings);
      setIsOpen(true);
    } catch {
      setAiMode(null);
      setAiSettings(null);
      setShowSetupPrompt(true);
    } finally {
      setIsChecking(false);
    }
  };
  const { position, setPosition, handleMouseDown, handleTouchStart } = useDraggableWidget({
    isMinimized: !isOpen, widthLimit, heightLimit,
    onClick: handleOpen,
    bottomInset: mobile ? MOBILE_BUBBLE_INSET : 10,
  });

  if (!enabled) return null;

  return (
    <>
    <div
      onMouseDown={fullscreen ? undefined : handleMouseDown}
      onTouchStart={fullscreen ? undefined : handleTouchStart}
      onKeyDown={(event) => {
        if (!isOpen && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          handleOpen();
        }
      }}
      role={isOpen ? undefined : 'button'}
      tabIndex={isOpen ? undefined : 0}
      aria-label={isOpen ? undefined : `Mở ${assistantName}`}
      aria-busy={isChecking}
      style={fullscreen
        ? { left: 0, top: 0, width: '100%', height: '100dvh' }
        : { left: position.x, top: position.y, width: widthLimit, height: heightLimit }}
      className={`fixed z-50 select-none bg-base-100 overflow-hidden ${
        fullscreen ? 'rounded-none' : `shadow-2xl border-2 border-primary ${resizing ? '' : 'transition-[width,height] duration-150'} ${isOpen ? 'rounded-2xl cursor-default' : 'rounded-full cursor-pointer'}`
      }`}
    >
      {isOpen && !mobile && (
        <div
          aria-hidden="true"
          onPointerDown={(event) => startResize(event, position, setPosition)}
          onMouseDown={(event) => event.stopPropagation()}
          onTouchStart={(event) => event.stopPropagation()}
          className="absolute top-0 left-0 z-10 h-5 w-5 cursor-nwse-resize touch-none"
        >
          <span className="absolute top-1.5 left-1.5 h-2.5 w-2.5 rounded-tl-md border-t-2 border-l-2 border-base-content/40" />
        </div>
      )}
      {isOpen ? null : <BotAvatar className="w-full h-full relative" modelUrl={modelUrl} />}
      {aiSettings ? (
        <div className={isOpen ? 'h-full' : 'hidden'}>
          <BotChatPanel
            key={`${aiSettings.mode}:${aiSettings.storeAiHistory}:${aiSettings.syncAiHistory}:${aiSettings.enableAiMemory}:${aiSettings.voiceConsent}`}
            assistantName={assistantName}
            mode={aiSettings.mode}
            onClose={() => setIsOpen(false)}
            shareAiConversationHistory={aiSettings.shareAiConversationHistory}
            storeAiHistory={aiSettings.storeAiHistory}
            syncAiHistory={aiSettings.syncAiHistory}
            enableAiMemory={aiSettings.enableAiMemory}
            userId={user._id}
            voiceURI={voiceURI}
            onConsentRequired={() => {
              setAiSettings(null);
              setIsOpen(false);
            }}
          />
        </div>
      ) : null}
    </div>
    {showSetupPrompt && (
      <Modal onClose={() => setShowSetupPrompt(false)} boxClassName="max-w-sm bg-base-100 border border-base-300 shadow-2xl">
        <h3 className="text-base font-bold mb-2">Cấu hình trợ lý</h3>
        <p className="text-sm text-base-content/70 mb-4">Bạn phải cấu hình trợ lý trước khi sử dụng.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" onClick={() => setShowSetupPrompt(false)}>Bỏ qua</Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => {
              setShowSetupPrompt(false);
              navigate('/settings?tab=ai');
            }}
          >
            Đồng ý
          </Button>
        </div>
      </Modal>
    )}
    </>
  );
}
