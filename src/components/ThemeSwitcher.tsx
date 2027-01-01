import { useId } from 'react';
import {
  DARK_THEME_LIST,
  LIGHT_THEME_LIST,
  useTheme,
  type ColorMode,
} from '../services/themeService';
import styles from './ThemeSwitcher.module.css';

const MODE_OPTIONS: readonly { value: ColorMode; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];

export function ThemeSwitcher() {
  const popoverId = useId();
  const {
    mode,
    systemMode,
    resolvedMode,
    darkTheme,
    lightTheme,
    setMode,
    setDarkTheme,
    setLightTheme,
  } = useTheme();

  const activeList = resolvedMode === 'dark' ? DARK_THEME_LIST : LIGHT_THEME_LIST;
  const activeThemeId = resolvedMode === 'dark' ? darkTheme : lightTheme;
  const activeTheme = activeList.find((item) => item.id === activeThemeId) ?? activeList[0];

  return (
    <div className={styles.wrapper}>
      <button
        type="button"
        popoverTarget={popoverId}
        className={styles.triggerBtn}
        aria-label={`Aparência: ${activeTheme.name} (${resolvedMode === 'dark' ? 'modo escuro' : 'modo claro'})`}
        title="Alterar modo claro/escuro e tema"
      >
        <span
          className={styles.triggerSwatch}
          style={{
            background: `linear-gradient(135deg, ${activeTheme.swatches[0]} 45%, ${activeTheme.swatches[2]} 45%)`,
          }}
          aria-hidden="true"
        />
        <span className={styles.triggerLabel}>Tema</span>
      </button>

      <div id={popoverId} popover="auto" className={styles.popoverPanel}>
        <div className={styles.panelHeader}>
          <div>
            <h2 className={styles.panelTitle}>Aparência</h2>
            <p className={styles.panelSubtitle}>
              {mode === 'system'
                ? `Seguindo o sistema (${systemMode === 'dark' ? 'escuro' : 'claro'})`
                : resolvedMode === 'dark'
                  ? 'Modo escuro ativo'
                  : 'Modo claro ativo'}
            </p>
          </div>
          <button
            type="button"
            popoverTarget={popoverId}
            popoverTargetAction="hide"
            aria-label="Fechar seletor de aparência"
            className={styles.closeBtn}
          >
            ×
          </button>
        </div>

        <fieldset className={styles.section}>
          <legend className={styles.sectionLabel}>Modo</legend>
          <div className={styles.modeSegmented}>
            {MODE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={mode === option.value}
                onClick={() => setMode(option.value)}
                className={mode === option.value ? styles.modeBtnActive : styles.modeBtn}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className={styles.section}>
          <legend className={styles.sectionLabel}>
            {resolvedMode === 'dark' ? 'Temas do modo escuro (4)' : 'Temas do modo claro (4)'}
          </legend>
          <div className={styles.themeGrid}>
            {activeList.map((theme) => {
              const isSelected = theme.id === activeThemeId;
              return (
                <button
                  key={theme.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (resolvedMode === 'dark') {
                      setDarkTheme(theme.id as typeof darkTheme);
                    } else {
                      setLightTheme(theme.id as typeof lightTheme);
                    }
                  }}
                  className={isSelected ? styles.themeCardActive : styles.themeCard}
                >
                  <span className={styles.swatchRow} aria-hidden="true">
                    {theme.swatches.map((hex, index) => (
                      <span
                        key={`${theme.id}-${index}`}
                        className={styles.swatchDot}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                  <span className={styles.themeName}>{theme.name}</span>
                  <span className={styles.themeSub}>{theme.subtitle}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
