/** Extracts a friendly message (and field errors) from an API error. */
export function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  if (error.friendly) return error.message;
  if (error.response?.data?.message) return error.response.data.message;
  if (error.code === 'ECONNABORTED') return 'The server took too long to respond.';
  if (!error.response) return 'Cannot reach the server. Check your connection or that the backend is running.';
  return fallback;
}

export function fieldErrors(error) {
  return error?.response?.data?.fieldErrors || {};
}
