(() => {
  'use strict';

  // Only the managed spam check runs on Bridge's registered web origin.
  // Fields, file selection, validation and all feedback stay on this page.
  const verifyOrigin = 'https://bridge.slk.one';
  const form = document.querySelector('form[data-native-intake]');
  if (!form) return;
  const survey = form.dataset.nativeIntake;
  const fields = form.querySelector('fieldset');
  const verify = form.querySelector('[data-verification]');
  const status = form.querySelector('[role="status"]');
  const error = form.querySelector('[role="alert"]');
  const submit = form.querySelector('[type="submit"]');
  const retry = form.querySelector('[data-retry]');
  const success = form.parentElement.querySelector('[data-success]');
  const file = form.querySelector('input[type="file"]');
  const resume = form.querySelector('textarea[name="resume"]');
  let id = crypto.randomUUID();
  let check;
  let timer;
  let token;
  let sending = false;
  let review = false;

  function stopCheck() {
    window.clearTimeout(timer);
    token = null;
    check = null;
    verify.replaceChildren();
  }

  function failedCheck(message) {
    stopCheck();
    status.textContent = '';
    error.textContent = message;
    retry.hidden = false;
    submit.hidden = true;
  }

  function startCheck() {
    stopCheck();
    retry.hidden = true;
    submit.hidden = false;
    status.textContent = 'Loading verification…';
    check = document.createElement('iframe');
    check.title = 'Spam verification';
    check.referrerPolicy = 'no-referrer';
    check.sandbox = 'allow-scripts allow-same-origin';
    const params = new URLSearchParams({ origin: location.origin, survey, id });
    check.src = verifyOrigin + '/surveys/view/verify.html#' + params;
    verify.replaceChildren(check);
    timer = window.setTimeout(() => failedCheck('Verification could not load. Please try again.'), 20000);
  }

  window.addEventListener('message', event => {
    if (!check || sending || event.origin !== verifyOrigin || event.source !== check.contentWindow) return;
    const data = event.data;
    if (data?.type !== 'bridge-verification' || data.survey !== survey || data.id !== id) return;
    window.clearTimeout(timer);
    if (data.status === 'verified' && typeof data.token === 'string' && data.token) {
      token = data.token;
      status.textContent = '';
    } else if (data.status === 'ready') {
      status.textContent = '';
      if (!token) timer = window.setTimeout(() => failedCheck('Verification timed out. Please try again.'), 120000);
    } else {
      failedCheck('Verification expired or failed. Your entries are still here.');
    }
  });

  retry.addEventListener('click', () => {
    error.textContent = '';
    startCheck();
    check.focus();
  });

  function validate() {
    for (const input of form.querySelectorAll('input[required], textarea[required]')) {
      input.setCustomValidity(input.value.trim() ? '' : 'Please complete this field.');
    }
    const email = form.querySelector('[type="email"]');
    if (email.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) {
      email.setCustomValidity('Enter a valid email address.');
    }
    if (file) {
      const chosen = file.files[0];
      let problem = '';
      if (chosen && (!chosen.size || chosen.size > 10 * 1024 * 1024 || !/\.(pdf|docx?)$/i.test(chosen.name))) {
        problem = 'Choose a nonempty PDF or Word file up to 10 MB.';
      }
      file.setCustomValidity(problem);
      resume.setCustomValidity(chosen || resume.value.trim() ? '' : 'Upload or paste your résumé.');
    }
    return form.reportValidity();
  }

  form.addEventListener('input', event => {
    event.target.setCustomValidity?.('');
    if (event.target === file) resume.setCustomValidity('');
    if (!retry.hidden || review) return;
    error.textContent = '';
  });

  form.noValidate = true;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || review || form.hidden || !validate()) return;
    if (!token) {
      if (!check) {
        if (retry.hidden) startCheck();
        else return retry.focus();
      }
      status.textContent = 'Please complete the spam check to continue.';
      check.focus();
      return;
    }

    const payload = new FormData(form);
    for (const input of form.querySelectorAll('input:not([type="file"]), textarea:not([name="resume"])')) {
      payload.set(input.name, input.value.trim());
    }
    payload.set('_submission_id', id);
    payload.set('turnstile_token', token);
    stopCheck();
    sending = true;
    fields.disabled = true;
    error.textContent = '';
    status.textContent = 'Sending…';
    const abort = new AbortController();
    const deadline = window.setTimeout(() => abort.abort(), 90000);
    try {
      const response = await fetch(form.action, {
        method: 'POST', body: payload, credentials: 'omit', redirect: 'error',
        headers: { Accept: 'application/json' }, signal: abort.signal,
      });
      const reply = await response.json();
      if (!response.ok || reply.ok !== true) {
        if (response.status === 422 && reply.error?.code === 'upload_failed') {
          // Bridge confirms that no response was started for this upload.
          id = crypto.randomUUID();
          error.textContent = 'The upload failed. Try again or paste your résumé below.';
        } else if (response.status === 409) {
          review = true;
          error.textContent = 'Your submission needs review. Please don’t send it again.';
        } else if (response.status === 429) {
          error.textContent = 'Please wait a minute before trying again.';
        } else if (response.status === 403) {
          error.textContent = 'Verification failed. Please verify again.';
        } else if ([400, 413, 422].includes(response.status) && typeof reply.error === 'string') {
          error.textContent = reply.error;
        } else {
          error.textContent = 'We couldn’t confirm receipt. Please verify and retry here.';
        }
        return;
      }
      form.reset();
      form.hidden = true;
      success.hidden = false;
      success.querySelector('[role="status"]').focus();
    } catch {
      error.textContent = 'We couldn’t confirm receipt. Check your connection and retry here.';
    } finally {
      window.clearTimeout(deadline);
      sending = false;
      status.textContent = '';
      if (!form.hidden) {
        fields.disabled = review;
        if (!review) startCheck(); // Keep the submission ID across ambiguous responses.
        error.focus();
      }
    }
  });

  success.querySelector('[data-again]').addEventListener('click', () => {
    id = crypto.randomUUID();
    success.hidden = true;
    form.hidden = false;
    fields.disabled = false;
    form.querySelector('[name="name"]').focus();
    startCheck();
  });

  fields.disabled = false;
  // Avoid loading a challenge that will expire before a visitor reaches the form.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        if (!check && retry.hidden && !sending && !form.hidden) startCheck();
      }
    }, { rootMargin: '200px' });
    observer.observe(verify);
  } else {
    startCheck();
  }
})();
