export const SESSION_EXPIRED_EVENT = 'expensenest:session-expired';
export const SESSION_AUTHENTICATED_EVENT = 'expensenest:session-authenticated';

export const expireSession = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
};

export const notifySessionAuthenticated = () => {
  window.dispatchEvent(new Event(SESSION_AUTHENTICATED_EVENT));
};
