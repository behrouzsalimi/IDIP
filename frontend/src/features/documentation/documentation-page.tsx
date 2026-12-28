import { useTranslation } from "react-i18next";
import {
  Activity, Wifi, Database, Server, Workflow, BarChart3,
  Brain, ShieldCheck, Clock3, Gauge, Factory, Droplets,
  Zap, Boxes, ArrowRight, ArrowLeft, Code2, Cpu,
} from "lucide-react";

const architecture = [
  { icon: Wifi, key: "opcua" },
  { icon: Workflow, key: "collection" },
  { icon: Activity, key: "processing" },
  { icon: Database, key: "storage" },
  { icon: Server, key: "api" },
  { icon: BarChart3, key: "dashboard" },
];

const technologies = [
  "python", "fastapi", "postgresql", "react",
  "typescript", "vite", "echarts", "docker",
];

const capabilities = [
  { icon: Activity, key: "monitoring" },
  { icon: Gauge, key: "kpi" },
  { icon: BarChart3, key: "history" },
  { icon: ShieldCheck, key: "quality" },
  { icon: Clock3, key: "retention" },
  { icon: Brain, key: "ai" },
];

const domains = [
  { icon: Zap, key: "power" },
  { icon: Droplets, key: "water" },
  { icon: Factory, key: "manufacturing" },
  { icon: Boxes, key: "oilGas" },
  { icon: Cpu, key: "mining" },
];

export default function DocumentationPage() {
  const { t, i18n } = useTranslation();
  const rtl = ["fa", "ckb"].includes(i18n.language);
  const Arrow = rtl ? ArrowLeft : ArrowRight;
  const tr = (key: string) => t(`documentation.${key}`);

  return (
    <div className="documentation-page" dir={rtl ? "rtl" : "ltr"}>
      <h1 className="docs-page-title">{tr("title")}</h1>
      <section className="docs-hero">
        <div className="docs-hero-icon"><Activity size={38} /></div>
        <span className="docs-eyebrow">{tr("eyebrow")}</span>
        <p>{tr("intro")}</p>
        <div className="docs-hero-tags">
          <span>Industrial IoT</span>
          <span>Data Engineering</span>
          <span>Analytics & BI</span>
          <span>AI</span>
        </div>
      </section>

      <section className="docs-section">
        <div className="docs-section-heading">
          <span className="docs-section-icon"><Workflow /></span>
          <div><h2>{tr("architectureTitle")}</h2><p>{tr("architectureDesc")}</p></div>
        </div>
        <div className="docs-architecture">
          {architecture.map(({ icon: Icon, key }, index) => (
            <div className="docs-architecture-item" key={key}>
              <div className="docs-architecture-card">
                <Icon size={27} />
                <strong>{tr(`architecture.${key}`)}</strong>
              </div>
              {index < architecture.length - 1 && <Arrow className="docs-flow-arrow" />}
            </div>
          ))}
        </div>
      </section>

      <section className="docs-section">
        <div className="docs-section-heading">
          <span className="docs-section-icon"><Wifi /></span>
          <div><h2>{tr("sourceTitle")}</h2><p>{tr("sourceDesc")}</p></div>
        </div>
        <div className="docs-source-card">
          <div className="docs-source-symbol"><Cpu size={32} /></div>
          <div className="docs-source-content">
            <h3>{tr("sourceName")}</h3>
            <p>{tr("sourceDetails")}</p>
            <a href="https://github.com/oriolrius/opc-ua-demo-server" target="_blank" rel="noreferrer">
              <Code2 size={17} /> {tr("githubLink")}
            </a>
          </div>
          <span className="docs-source-badge">{tr("demoBadge")}</span>
        </div>
        <div className="docs-notice">{tr("syntheticNotice")}</div>
      </section>

      <section className="docs-section">
        <div className="docs-section-heading">
          <span className="docs-section-icon"><Workflow /></span>
          <div><h2>{tr("pipelineTitle")}</h2><p>{tr("pipelineDesc")}</p></div>
        </div>
        <div className="docs-pipeline">
          {["collect", "validate", "clean", "store", "aggregate", "analyze", "visualize"].map((key, index) => (
            <div className="docs-pipeline-step" key={key}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <strong>{tr(`pipeline.${key}`)}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="docs-section">
        <div className="docs-section-heading">
          <span className="docs-section-icon"><Boxes /></span>
          <div><h2>{tr("technologyTitle")}</h2><p>{tr("technologyDesc")}</p></div>
        </div>
        <div className="docs-tech-grid">
          {technologies.map((key) => (
            <div className="docs-tech-card" key={key}>
              <span>{key === "postgresql" ? "PG" : key.slice(0, 2).toUpperCase()}</span>
              <strong>{tr(`technologies.${key}`)}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="docs-section">
        <div className="docs-section-heading">
          <span className="docs-section-icon"><Gauge /></span>
          <div><h2>{tr("capabilitiesTitle")}</h2><p>{tr("capabilitiesDesc")}</p></div>
        </div>
        <div className="docs-card-grid">
          {capabilities.map(({ icon: Icon, key }) => (
            <article className="docs-info-card" key={key}>
              <Icon size={25} />
              <h3>{tr(`capabilities.${key}.title`)}</h3>
              <p>{tr(`capabilities.${key}.description`)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="docs-section">
        <div className="docs-section-heading">
          <span className="docs-section-icon"><Factory /></span>
          <div><h2>{tr("domainsTitle")}</h2><p>{tr("domainsDesc")}</p></div>
        </div>
        <div className="docs-domain-grid">
          {domains.map(({ icon: Icon, key }) => (
            <div className="docs-domain-card" key={key}>
              <Icon size={28} /><strong>{tr(`domains.${key}`)}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="docs-section docs-security">
        <ShieldCheck size={30} />
        <div><h2>{tr("securityTitle")}</h2><p>{tr("securityDesc")}</p></div>
      </section>

      <section className="docs-section docs-roadmap">
        <h2>{tr("roadmapTitle")}</h2>
        <div className="docs-roadmap-grid">
          <div><span className="docs-status current">{tr("currentLabel")}</span><p>{tr("currentFeatures")}</p></div>
          <div><span className="docs-status planned">{tr("plannedLabel")}</span><p>{tr("plannedFeatures")}</p></div>
        </div>
      </section>
    </div>
  );
}
