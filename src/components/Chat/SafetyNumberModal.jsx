import { useState, useEffect } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Cancel01Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { computeSafetyNumber, repinUserDevices, verifiedKey } from '../../crypto';
import { getUserDevices } from '../../api/users.api';
import { safeGet, safeSet } from '../../utils/safeStorage';

export default function SafetyNumberModal({ user, contactUser, onClose, zIndex }) {
  const [myFingerprint, setMyFingerprint] = useState('Đang tính toán...');
  const [contactFingerprint, setContactFingerprint] = useState('Đang tính toán...');
  const storageKey = verifiedKey(user._id, contactUser._id);
  const [contactDevices, setContactDevices] = useState([]);
  // Modal luôn mount mới mỗi lần mở nên đọc 1 lần lúc mount là đủ.
  const [isVerified, setIsVerified] = useState(() => safeGet(localStorage, storageKey) === 'true');

  useEffect(() => {
    const calcFingerprints = async () => {
      setMyFingerprint(await computeSafetyNumber(user.devices) || 'Chưa đăng ký thiết bị');

      try {
        const devices = await getUserDevices(contactUser._id);
        setContactDevices(devices || []);
        setContactFingerprint(await computeSafetyNumber(devices) || 'Chưa đăng ký thiết bị');
      } catch (err) {
        console.error('[E2EE] Không thể tải thiết bị của đối phương:', err);
        setContactFingerprint('Không thể tải mã của đối phương');
      }
    };

    calcFingerprints();
  }, [user, contactUser, storageKey]);

  // Xác minh = tin bộ khóa đang hiển thị: ghim lại khóa hiện tại của đối phương.
  const toggleVerify = async () => {
    const nextState = !isVerified;
    if (nextState && !contactDevices.length) return;
    if (nextState) await repinUserDevices(String(contactUser._id), contactDevices);
    setIsVerified(nextState);
    safeSet(localStorage, storageKey, nextState ? 'true' : 'false');
  };

  return (
    <Modal onClose={onClose} boxClassName="max-w-md bg-base-100 border border-base-300 shadow-2xl" zIndex={zIndex}>
        <div className="flex items-center justify-between border-b border-base-300 pb-3 mb-4">
          <h3 className="text-base font-bold flex items-center gap-1.5">
            🔐 Mã An Toàn (Safety Number)
          </h3>
          <Button onClick={onClose} size="sm" circle aria-label="Đóng">
            <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={1.8} />
          </Button>
        </div>

        <div className="text-xs text-base-content/70 space-y-3">
          <p>
            So sánh mã an toàn này với đối phương qua kênh liên lạc trực tiếp (quét mã / điện thoại) để đảm bảo không ai can thiệp vào cuộc trò chuyện.
          </p>

          <div className="bg-base-200 border border-base-300 rounded-xl p-3.5 space-y-2">
            <span className="text-[11px] font-bold text-base-content/60 uppercase tracking-wider">Mã của bạn ({user.nickname || user.username})</span>
            <p className="font-mono text-xs font-bold text-base-content break-all leading-relaxed bg-base-100 border border-base-300 p-2 rounded-lg text-center select-all">
              {myFingerprint}
            </p>
          </div>

          <div className="bg-base-200 border border-base-300 rounded-xl p-3.5 space-y-2">
            <span className="text-[11px] font-bold text-base-content/60 uppercase tracking-wider">Mã của {contactUser.nickname || contactUser.username}</span>
            <p className="font-mono text-xs font-bold text-base-content break-all leading-relaxed bg-base-100 border border-base-300 p-2 rounded-lg text-center select-all">
              {contactFingerprint}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-base-300 mt-3">
          <Button
            onClick={toggleVerify}
            variant={isVerified ? 'success' : 'ghost'}
            size="sm" pill className={isVerified ? '' : 'bg-base-200'}
          >
            {isVerified ? <span className="inline-flex items-center gap-1"><HugeiconsIcon icon={CheckmarkCircle02Icon} size={16} strokeWidth={1.8} />Đã xác minh an toàn</span> : 'Đánh dấu đã xác minh'}
          </Button>

          <Button onClick={onClose} size="sm" pill className="bg-base-200">
            Đóng
          </Button>
        </div>
    </Modal>
  );
}
