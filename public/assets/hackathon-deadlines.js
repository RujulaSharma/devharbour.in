(() => {
  const events = [
    {
      id: 'dev-sprint', name: 'DevSprint India Hackathon', date: '2027-02-07',
      start: '2026-12-26T00:00:00+05:30', cutoff: '2027-02-06T00:00:00+05:30',
      deadline: '6 February 2027, 12:00 AM IST',
      slug: 'devsprint-india-hackathon-devharbour-1893905',
      schedule: 'Onion Air releases the problem statements on 6 February at 8:00 PM IST. Unstop shows conflicting submission start times on 7 February. Check the official listing for confirmation and the submission deadline.',
      tracks: 'Choose a published problem statement and build with any technology stack. Students, developers and tech enthusiasts are eligible.',
      rewards: 'Onion Air lists certificates for winners, runners-up and valid submissions. AI credits and .xyz domains are proposed and subject to sponsor confirmation.',
    },
    {
      id: 'asia-hackathon', name: 'Asia Hackathon 2027', date: '2027-01-03',
      start: '2026-12-13T00:00:00+05:30', cutoff: '2027-01-03T00:00:00+05:30',
      deadline: '3 January 2027, 12:00 AM IST',
      slug: 'asia-hackathon-2027-devharbour-1859609',
      schedule: 'Problem statements and submissions are scheduled for 3 January. Eligible entries proceed to evaluation.',
      tracks: 'AI, web and mobile, cybersecurity, cloud, healthcare, education, fintech, sustainability, smart cities and accessibility.',
      rewards: '₹12,000 in cash prizes split ₹6,000, ₹4,000 and ₹2,000. Certificates and eligible .xyz, ArgosX, Languify and Fueler benefits are listed on Unstop. Partner terms and availability apply.',
    },
  ];

  function registrationState(now, start, cutoff) {
    if (now < start) return 'upcoming';
    if (now >= cutoff) return 'closed';
    return 'open';
  }

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function unstopLink(event, label) {
    const link = node('a', label, 'zb');
    link.href = 'https://unstop.com/hackathons/' + event.slug;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }

  const controls = [];
  for (const event of events) {
    const targets = [
      document.querySelector('#' + event.id + ' .hack-body'),
      ...[...document.querySelectorAll('#hkl .hkb')].filter(card => card.querySelector('h3')?.textContent === event.name),
    ].filter(Boolean);
    for (const target of targets) {
      const status = target.querySelector('.hack-status,.hks');
      if (!status) continue;
      status.setAttribute('aria-live', 'polite');
      const group = node('div', '', 'event-registration');
      const cutoff = node('p', 'Registration deadline · ' + event.deadline, 'event-cutoff');
      const timer = node('p', '', 'event-countdown');
      const action = node('div');
      group.append(cutoff, timer, action);
      target.append(group);
      controls.push({event, status, timer, action, state: '', start: Date.parse(event.start), end: Date.parse(event.cutoff)});
      if (!target.classList.contains('hack-body')) continue;

      const details = node('details', '', 'event-details');
      const schedule = node('dl');
      const information = [
        ['Schedule', event.schedule],
        ['Eligibility and tracks', event.tracks],
        ['Entry', 'Free, online and individual. Build an original project during the competition window.'],
        ['What to submit', 'Problem statement, description, repository, working prototype, demo video and tools used. Disclose AI-assisted work and third-party resources.'],
        ['Judging', 'Originality 25, implementation 20, functionality 20, relevance 15, usability 10 and presentation 10.'],
        ['Prizes and certificates', event.rewards],
      ];
      for (const [label, value] of information) schedule.append(node('dt', label), node('dd', value));
      details.append(node('summary', 'Schedule, rules and prizes'), schedule, unstopLink(event, 'Official event details ↗'));
      target.append(details);
    }
  }

  function refresh() {
    const now = Date.now();
    const indiaDay = new Date(now + 19800000).toISOString().slice(0, 10);
    for (const control of controls) {
      const {event, start, end, status, timer, action} = control;
      const state = registrationState(now, start, end);
      if (state !== control.state) {
        control.state = state;
        status.textContent = {open: 'Registration open', upcoming: 'Registration opens soon', closed: 'Registration closed'}[state];
        status.classList.toggle('hack-status--closed', state !== 'open');
        status.classList.toggle('live', state === 'open');
        action.replaceChildren();
        if (state === 'open') action.append(unstopLink(event, 'Register on Unstop ↗'));
      }
      if (state === 'closed') {
        timer.textContent = indiaDay > event.date ? 'Scheduled event date has passed.' : 'Registration deadline has passed.';
        continue;
      }
      const seconds = Math.max(0, Math.ceil(((state === 'open' ? end : start) - now) / 1000));
      const minutes = Math.ceil(seconds / 60);
      const label = state === 'open' ? 'Time left to register' : 'Registration opens in';
      timer.textContent = label + ' · ' + Math.floor(minutes / 1440) + 'd ' + Math.floor(minutes / 60) % 24 + 'h ' + minutes % 60 + 'm';
    }
  }

  refresh();
  if (controls.length) {
    setInterval(refresh, 1000);
    addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
  }
})();
