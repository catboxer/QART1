import React from 'react';

/** LMU logo, shown at the top of the consent, welcome-back and summary pages. */
export default function LmuLogo({ align = 'left' }) {
  return (
    <img
      src={`${process.env.PUBLIC_URL}/lmu-logo.png`}
      alt="Ludwig-Maximilians-Universität München"
      style={{
        height: 56,
        width: 'auto',
        display: 'block',
        marginBottom: 16,
        marginLeft: align === 'center' ? 'auto' : 0,
        marginRight: align === 'center' ? 'auto' : 0,
      }}
    />
  );
}
