// Khớp tên người nhận với danh bạ local; không gửi danh bạ ra ngoài.
import { normalizeText } from './commandParser.js';

// contacts: [{ id, name }]. Khớp chính xác ưu tiên; không có thì khớp chứa chuỗi.
export const matchContacts = (contacts, query) => {
  const wanted = normalizeText(query);
  if (!wanted) return [];
  const named = contacts.map((contact) => ({ contact, name: normalizeText(contact.name) }));
  const exact = named.filter(({ name }) => name === wanted);
  const found = exact.length ? exact : named.filter(({ name }) => name.includes(wanted));
  return found.map(({ contact }) => contact);
};

// Khoảng cách chỉnh sửa Levenshtein giữa hai chuỗi.
const editDistance = (a, b) => {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
};

// Số lỗi tối đa chấp nhận theo độ dài truy vấn; chuỗi quá ngắn không khớp mờ.
const allowedErrors = (length) => (length >= 6 ? 2 : length >= 3 ? 1 : 0);

// So truy vấn với cả tên đầy đủ và từng cụm từ liên tiếp cùng số từ trong tên (nhắc "Lan" trong "Lan Anh").
const nameDistance = (name, wanted, wordCount) => {
  const words = name.split(' ');
  const candidates = [name];
  for (let i = 0; i + wordCount <= words.length; i += 1) candidates.push(words.slice(i, i + wordCount).join(' '));
  return Math.min(...candidates.map((candidate) => editDistance(candidate, wanted)));
};

// Trả về { matches, fuzzy }. fuzzy = true khi chỉ khớp nhờ chịu lỗi nhận dạng — phải hỏi xác nhận trước khi dùng.
export const findContacts = (contacts, query) => {
  const exact = matchContacts(contacts, query);
  if (exact.length) return { matches: exact, fuzzy: false };
  const wanted = normalizeText(query);
  const limit = allowedErrors(wanted.length);
  if (!wanted || limit === 0) return { matches: [], fuzzy: false };
  const wordCount = wanted.split(' ').length;
  const scored = contacts
    .map((contact) => ({ contact, distance: nameDistance(normalizeText(contact.name), wanted, wordCount) }))
    .filter(({ distance }) => distance <= limit);
  if (!scored.length) return { matches: [], fuzzy: false };
  const best = Math.min(...scored.map(({ distance }) => distance));
  return { matches: scored.filter(({ distance }) => distance === best).map(({ contact }) => contact), fuzzy: true };
};
