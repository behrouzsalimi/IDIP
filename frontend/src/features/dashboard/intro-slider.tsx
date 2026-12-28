import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Activity, Wifi, Database, BarChart3, Brain,
  ChevronLeft, ChevronRight,
} from "lucide-react";

const slides = [
  { key: "intro", icon: Activity },
  { key: "iot", icon: Wifi },
  { key: "engineering", icon: Database },
  { key: "analytics", icon: BarChart3 },
  { key: "ai", icon: Brain },
];

export default function IntroSlider() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [active, setActive] = useState(0);
  const rtl = ["fa", "ckb"].includes(i18n.language);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % slides.length);
    }, 7000);

    return () => window.clearInterval(timer);
  }, []);

  const move = (direction: number) => {
    setActive((current) =>
      (current + direction + slides.length) % slides.length
    );
  };

  const slide = slides[active];
  const Icon = slide.icon;

  return (
    <section className="intro-slider docs-slider-link" dir={rtl ? "rtl" : "ltr"} onClick={() => navigate("/documentation")} role="link" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") navigate("/documentation"); }}>
      <div className="intro-slider-content" key={slide.key}>
        <div className="intro-slider-icon">
          <Icon size={34} strokeWidth={1.7} />
        </div>

        <div className="intro-slider-text">
          <span className="intro-slider-label">
            {t("dashboard.introSlider.label")}
          </span>
          <h2>{t(`dashboard.introSlider.slides.${slide.key}.title`)}</h2>
          <p>{t(`dashboard.introSlider.slides.${slide.key}.description`)}</p>
        </div>
      </div>

      <button
        className="intro-slider-arrow"
        onClick={(event) => { event.stopPropagation(); move(rtl ? 1 : -1); }}
        aria-label="Previous slide"
      >
        <ChevronLeft />
      </button>

      <div className="intro-slider-dots">
        {slides.map((item, index) => (
          <button
            key={item.key}
            className={index === active ? "active" : ""}
            onClick={(event) => { event.stopPropagation(); setActive(index); }}
            aria-label={`Slide ${index + 1}`}
          />
        ))}
      </div>

      <button
        className="intro-slider-arrow"
        onClick={(event) => { event.stopPropagation(); move(rtl ? -1 : 1); }}
        aria-label="Next slide"
      >
        <ChevronRight />
      </button>
    </section>
  );
}

