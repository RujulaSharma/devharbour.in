(() => {
  if (location.protocol === 'file:' || typeof EventSource !== 'function') return;
  let stream = null;
  let resumeSnapshot = false;

  function receive(event) {
    try {
      const data = JSON.parse(event.data);
      if (data.type === 'project_voted' && data.projectTitle && typeof data.votesCount === 'number') {
        serverVotes[data.projectId?.startsWith('orcathon-') ? data.projectId : data.projectTitle] = data.votesCount;
        rp();
        if (data.message) toast(data.message);
      } else if (data.type === 'challenge_solved' && data.data) {
        toast(`Live: ${data.data.username || 'A developer'} solved ${data.data.title}!`);
        refreshVisibleLeaderboard();
      } else if (data.type === 'user_joined' && data.message) {
        toast(`✦ ${data.message}`);
        refreshVisibleLeaderboard();
      }
    } catch {
      // Ignore malformed events without interrupting navigation or the current view.
    }
  }

  function stop() {
    if (!stream) return;
    stream.close();
    stream = null;
    resumeSnapshot = true;
  }
  function start() {
    if (document.hidden || stream) return;
    try {
      stream = new EventSource('/api/events');
      stream.onmessage = receive;
      if (resumeSnapshot) {
        resumeSnapshot = false;
        refreshFeaturedLikes(++projectLikesRefresh);
        loadOrcathonGallery();
        refreshVisibleLeaderboard();
      }
    } catch { stream = null; }
  }
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', start);
  start();
})();
