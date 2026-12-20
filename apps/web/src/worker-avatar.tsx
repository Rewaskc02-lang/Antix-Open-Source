export function WorkerAvatar() {
  return (
    <aside className="worker-portrait" aria-label="Rewas’s robot avatar">
      <div className="robot-stage" aria-hidden="true">
        <div className="robot-orbit" />
        <div className="robot-model">
          <div className="robot-antenna" />
          <div className="robot-head">
            <div className="robot-visor">
              <i />
              <i />
            </div>
          </div>
          <div className="robot-body">
            <span>RK</span>
          </div>
        </div>
      </div>
      <footer>
        <span>Operator</span>
        <strong>Rewas Khatri</strong>
      </footer>
    </aside>
  );
}
