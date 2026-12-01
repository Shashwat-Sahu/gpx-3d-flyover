import React from 'react';
import { CheckCircle2, Download, Film, Loader2, X, AlertTriangle } from 'lucide-react';
import type { ExportStatus } from '../types/gpx';

interface ExportModalProps {
  status: ExportStatus;
  onCancel: () => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  status,
  onCancel,
  onClose,
}) => {
  if (status.state === 'idle') return null;

  const pct = Math.round(status.progress * 100);

  return (
    <div className="modal-backdrop">
      <div className="export-modal">
        <div className="modal-header">
          <div className="modal-title-group">
            <Film size={18} className="accent-icon" />
            <h3>
              {status.state === 'done'
                ? '3D Flyover Video Ready'
                : status.state === 'error'
                  ? 'Export Interrupted'
                  : 'Rendering 3D Flyover Video'}
            </h3>
          </div>
          {status.state === 'done' || status.state === 'error' ? (
            <button type="button" className="icon-close-btn" onClick={onClose}>
              <X size={18} />
            </button>
          ) : null}
        </div>

        {(status.state === 'recording' || status.state === 'finalizing') && (
          <div className="modal-body">
            <div className="render-progress-header">
              <span className="render-status-pill">
                <Loader2 size={14} className="spin" />
                {status.state === 'finalizing'
                  ? 'Finalizing MP4 file...'
                  : `Rendering ${status.formatLabel}`}
              </span>
              <strong>
                {pct}%{status.etaSec !== undefined && status.etaSec !== null && status.etaSec > 0 ? ` · ~${status.etaSec}s left` : ''}
              </strong>
            </div>

            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>

            <p className="modal-hint">
              Rendering frame-by-frame at a constant 24 fps so playback stays silky smooth. Tip: switch to 720p HD (Fast) for 2× quicker exports.
            </p>

            <div className="modal-actions">
              <button type="button" className="secondary-btn" onClick={onCancel}>
                Cancel Render
              </button>
            </div>
          </div>
        )}

        {status.state === 'done' && status.downloadUrl && (
          <div className="modal-body">
            <div className="success-banner">
              <CheckCircle2 size={16} />
              <span>
                Rendered cleanly in <strong>{status.formatLabel}</strong> with 3D terrain & telemetry HUD.
              </span>
            </div>

            <div className="video-preview-box">
              <video
                src={status.downloadUrl}
                controls
                autoPlay
                loop
                playsInline
                className="exported-video-player"
              />
            </div>

            <div className="modal-actions">
              <button type="button" className="secondary-btn" onClick={onClose}>
                Back to Studio
              </button>
              <a
                href={status.downloadUrl}
                download={status.fileName || 'gpx-3d-flyover.webm'}
                className="primary-btn"
              >
                <Download size={16} />
                Download Video
              </a>
            </div>
          </div>
        )}

        {status.state === 'error' && (
          <div className="modal-body">
            <div className="error-banner">
              <AlertTriangle size={16} />
              <span>{status.errorMessage || 'Unable to export video in this browser.'}</span>
            </div>
            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
