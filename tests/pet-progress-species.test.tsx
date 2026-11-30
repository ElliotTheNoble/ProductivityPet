import * as RNTL from '@testing-library/react-native';

import { PetStageIcon } from '@/components/pet-stage-icon';
import { getSpeciesStagePicture, SPECIES_IDS } from '@/utils/pet-species';
import { registerTutorialPanel, reportTutorialPanelOpen, openTutorialPanel, closeTutorialPanel, isTutorialPanelOpen, resetTutorialPanels } from '@/utils/tutorial-panels';

// The picture handed to the image is recorded so each growth icon can be checked against the selected animal.
const mockSources: unknown[] = [];
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: (props: { source: unknown }) => { mockSources.push(props.source); return <V testID="picture" />; } };
});

describe('Pet Progress growth icons follow the selected animal', () => {
  const cases = SPECIES_IDS.filter((s) => s !== 'cat').flatMap((s) => (['Hatchling', 'Baby', 'Young', 'Adult'] as const).map((stage) => [s, stage] as const));
  test.each(cases)('%s %s shows its own picture', async (species, stage) => {
    mockSources.length = 0;
    await RNTL.render(<PetStageIcon stage={stage} species={species} />);
    expect(mockSources).toContain(getSpeciesStagePicture(species, stage)!.source);
  });
  test('the kitty keeps its original crop (not an own-picture source)', async () => {
    mockSources.length = 0;
    await RNTL.render(<PetStageIcon stage="Baby" species="cat" />);
    expect(mockSources).not.toContain(getSpeciesStagePicture('shiba', 'Baby')!.source);
  });
});

describe('the tutorial panel bridge', () => {
  beforeEach(() => resetTutorialPanels());
  test('open and close call what Home registered, and the reported state follows', () => {
    const panel = { open: jest.fn(), close: jest.fn() };
    const forget = registerTutorialPanel('progress', panel);
    openTutorialPanel('progress');
    closeTutorialPanel('progress');
    expect(panel.open).toHaveBeenCalledTimes(1);
    expect(panel.close).toHaveBeenCalledTimes(1);
    reportTutorialPanelOpen('progress', true);
    expect(isTutorialPanelOpen('progress')).toBe(true);
    expect(isTutorialPanelOpen('features')).toBe(false);
    forget(); // leaving the screen forgets the panel and its open state
    expect(isTutorialPanelOpen('progress')).toBe(false);
    openTutorialPanel('progress');
    expect(panel.open).toHaveBeenCalledTimes(1);
  });
});
