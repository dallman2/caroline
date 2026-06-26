import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  };

  public static getDerivedStateFromError(error: Error): State {
    // Update state so the next render will show the fallback UI.
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // eslint-disable-next-line no-restricted-syntax -- React error boundary must log to console for dev tools
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div style={{
          padding: '48px',
          margin: '48px auto',
          maxWidth: '800px',
          border: '1px solid var(--aperture-rust)',
          backgroundColor: 'var(--bg-inset)',
          color: 'var(--text-h)',
          fontFamily: 'var(--mono)',
          textAlign: 'left',
          position: 'relative',
          boxShadow: 'var(--shadow)'
        }}>
          <div style={{ 
            position: 'absolute', 
            top: 0, 
            left: 0, 
            width: '100%', 
            height: '4px', 
            backgroundColor: 'var(--aperture-rust)' 
          }} />
          <h2 style={{ 
            fontFamily: 'var(--heading)', 
            color: 'var(--aperture-rust)', 
            fontSize: '24px', 
            fontWeight: 'bold', 
            margin: '0 0 24px 0',
            letterSpacing: '0.1em'
          }}>
            Something went wrong
          </h2>
          <p style={{ fontWeight: 'bold', fontSize: '14px', marginBottom: '16px' }}>
            {this.state.error?.message}
          </p>
          <div style={{ 
            fontSize: '11px', 
            color: 'var(--text)', 
            marginBottom: '32px',
            lineHeight: '1.6'
          }}>
            The facility has encountered an irrecoverable logic anomaly. <br/>
            Correlation ID: {Math.random().toString(36).substring(7)}
          </div>
          
          <details style={{ 
            whiteSpace: 'pre-wrap', 
            padding: '16px', 
            backgroundColor: 'rgba(0,0,0,0.1)', 
            fontSize: '10px', 
            color: 'var(--text)',
            border: '1px solid var(--border)',
            marginBottom: '32px'
          }}>
            <summary style={{ cursor: 'pointer', marginBottom: '8px' }}>View Details</summary>
            {this.state.error?.stack}
          </details>

          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '12px 24px',
              backgroundColor: 'var(--aperture-rust)',
              color: 'white',
              border: 'none',
              fontFamily: 'var(--mono)',
              fontSize: '12px',
              fontWeight: 'bold',
              cursor: 'pointer',
              textTransform: 'uppercase',
              letterSpacing: '1px'
            }}
          >
            Reload
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
