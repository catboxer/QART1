import React from 'react';

export default function MaxSessionsScreen() {
  return (
    <div className="App" style={{ textAlign: 'left', padding: 24 }}>
      <h1 style={{ marginTop: 0 }}>Thank You for Participating</h1>
      <p>
        You have completed the maximum number of sessions for this
        study. Your contributions are appreciated and have been
        recorded.
      </p>
      <p>
        Please contact the study administrator if you have questions
        or would like to continue participating in future phases of
        the research.
      </p>
      <p>
        <a href="mailto:a.campbell@lmu.de">a.campbell@lmu.de</a>
      </p>
    </div>
  );
}
