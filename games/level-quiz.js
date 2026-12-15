(() => {
  const origin = location.protocol === 'file:' ? 'null' : location.origin;
  const targetOrigin = origin === 'null' ? '*' : origin;
  const dialog = document.createElement('dialog');
  dialog.className = 'level-quiz';
  dialog.setAttribute('aria-labelledby', 'level-quiz-title');
  dialog.innerHTML = `
    <div class="level-quiz-header">
      <button type="button" class="level-quiz-close" aria-label="Закрыть квиз">×</button>
      <h2 id="level-quiz-title" tabindex="-1"></h2>
      <span class="level-quiz-count" aria-live="polite"></span>
    </div>
    <div class="level-quiz-body"></div>`;
  document.body.append(dialog);

  const body = dialog.querySelector('.level-quiz-body');
  const title = dialog.querySelector('h2');
  const count = dialog.querySelector('.level-quiz-count');
  const closeButton = dialog.querySelector('.level-quiz-close');
  const copy = {
    ru: {
      open: level => `Открыть уровень ${level}`,
      done: level => `Уровень ${level} открыт`,
      progress: (value, total) => `${value} из ${total}`,
      welcome: level => `Закрепи 3 слова, чтобы открыть уровень ${level}. Ответь по каждому слову в обе стороны.`,
      start: 'Пройти квиз', resume: 'Продолжить квиз', close: 'Закрыть квиз',
      newWord: 'Новое слово', next: 'Дальше', question: 'К вопросу',
      toRussian: 'Выбери перевод', toEnglish: 'Выбери слово на английском',
      correct: 'Верно!', answer: value => `Правильный ответ — ${value}`,
      play: 'Играть дальше', retry: 'Повторить', loading: 'Загружаем квиз…',
      error: 'Не удалось сохранить квиз. Попробуй ещё раз.',
      standalone: 'Открой игру из каталога BeWords.'
    },
    en: {
      open: level => `Unlock level ${level}`,
      done: level => `Level ${level} unlocked`,
      progress: (value, total) => `${value} of ${total}`,
      welcome: level => `Practise 3 words to unlock level ${level}. Answer each word in both directions.`,
      start: 'Start quiz', resume: 'Continue quiz', close: 'Close quiz',
      newWord: 'New word', next: 'Next', question: 'Go to question',
      toRussian: 'Choose the Russian translation', toEnglish: 'Choose the English word',
      correct: 'Correct!', answer: value => `Correct answer: ${value}`,
      play: 'Keep playing', retry: 'Try again', loading: 'Loading quiz…',
      error: 'The quiz could not be saved. Try again.',
      standalone: 'Open the game from the BeWords catalogue.'
    }
  };
  let labels = copy.ru;
  let gate;
  let key;
  let unlock;

  function send(action, extra) {
    window.parent.postMessage({ type: 'bewords:level-quiz', action, key, ...extra }, targetOrigin);
  }

  function text(tag, value) {
    const element = document.createElement(tag);
    element.textContent = value;
    return element;
  }

  function button(label, click, className = 'level-quiz-action') {
    const element = text('button', label);
    element.type = 'button';
    element.className = className;
    element.addEventListener('click', () => {
      element.disabled = true;
      click();
    });
    return element;
  }

  function close() {
    gate = null;
    key = null;
    unlock = null;
    dialog.close();
  }

  function finish() {
    const next = unlock;
    close();
    next();
  }

  function render(data) {
    title.textContent = data.kind === 'done' ? labels.done(data.level) : labels.open(gate.level);
    count.textContent = data.progress == null ? '' : labels.progress(data.progress, data.total);
    if (data.kind !== 'feedback') body.replaceChildren();

    switch (data.kind) {
      case 'welcome':
        body.append(text('p', labels.welcome(data.level)),
          button(data.progress ? labels.resume : labels.start, () => send('start')));
        break;
      case 'intro': {
        const word = text('h3', data.english);
        word.lang = 'en';
        body.append(text('p', labels.newWord), word, text('p', data.translation),
          button(labels.question, () => send('preview', { revision: data.revision })));
        break;
      }
      case 'question': {
        const prompt = text('h3', data.prompt);
        prompt.lang = data.toRussian ? 'en' : 'ru';
        const options = document.createElement('div');
        options.className = 'level-quiz-options';
        data.options.forEach((value, option) => {
          const choice = button(value, () => {
            choice.dataset.chosen = '';
            for (const other of options.children) other.disabled = true;
            send('answer', { revision: data.revision, option });
          }, 'level-quiz-option');
          choice.lang = data.toRussian ? 'ru' : 'en';
          options.append(choice);
        });
        body.append(text('p', data.toRussian ? labels.toRussian : labels.toEnglish),
          prompt, options);
        break;
      }
      case 'feedback': {
        const options = body.querySelector('.level-quiz-options');
        options?.children[data.correctIndex]?.classList.add('is-correct');
        if (!data.correct) options?.querySelector('[data-chosen]')?.classList.add('is-wrong');
        const feedback = text('p', data.correct ? labels.correct : labels.answer(data.answer));
        feedback.setAttribute('role', 'status');
        body.append(feedback);
        if (data.complete) {
          title.textContent = labels.done(data.level);
          body.append(button(labels.play, finish));
        } else {
          body.append(button(labels.next, () => send('start')));
        }
        body.lastChild.focus();
        return;
      }
      case 'done':
        body.append(button(labels.play, finish));
        break;
      case 'error':
        body.append(text('p', labels.error),
          button(labels.retry, () => send('open', gate)));
        break;
    }
    title.focus();
  }

  closeButton.onclick = close;
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });

  window.addEventListener('message', event => {
    const data = event.data;
    if (event.source !== window.parent || event.origin !== origin || !gate ||
        data?.type !== 'bewords:level-quiz-update' || data.level !== gate.level ||
        (key && data.key !== key)) return;
    key = data.key;
    render(data);
  });

  window.GameLevelQuiz = {
    open(details, onUnlock) {
      labels = document.documentElement.lang === 'en' ? copy.en : copy.ru;
      closeButton.setAttribute('aria-label', labels.close);
      gate = details;
      unlock = onUnlock;
      key = null;
      title.textContent = labels.open(gate.level);
      count.textContent = '';
      body.replaceChildren(text('p', window.parent === window ? labels.standalone : labels.loading));
      if (!dialog.open) dialog.showModal();
      if (window.parent !== window) send('open', gate);
    }
  };
})();
