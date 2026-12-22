// Copyright 2026 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  onTestFinished,
} from 'vitest';
import { Component, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import {
  ComnAuthService,
  ComnSettingsService,
  CrucibleThemeService,
} from '@cmusei/crucible-common';
import {
  CardService,
  CollectionService,
  Exhibit,
  ExhibitPermission,
  ExhibitService,
  SystemPermission,
  Team,
  TeamCardService,
  TeamService,
  UserArticleService,
  UserService,
} from 'src/app/generated/api';
import {
  ApplicationArea,
  SignalRService,
} from 'src/app/services/signalr.service';
import { XApiService } from 'src/app/services/xapi/xapi.service';
import { TopbarView } from 'src/app/components/shared/top-bar/topbar.models';
import { TeamQuery } from 'src/app/data/team/team.query';
import { ExhibitStore } from 'src/app/data/exhibit/exhibit.store';
import { renderComponent } from 'src/app/test-utils/render-component';
import { ApiStub } from 'src/app/test-utils/api-stub';
import { activatedRouteStub } from 'src/app/test-utils/activated-route';
import {
  PermissionGrants,
  permissionDataProviders,
} from 'src/app/test-utils/mock-permission-data.service';
import { HomeAppComponent } from './home-app.component';
import { TopbarComponent } from 'src/app/components/shared/top-bar/topbar.component';
import { WallComponent } from 'src/app/components/wall/wall.component';
import { ArchiveComponent } from 'src/app/components/archive/archive.component';
import {
  captureUnhandledRejections,
  flush,
} from 'src/app/test-utils/unhandled-rx-errors';

@Component({ selector: 'app-topbar', template: '' })
class TopbarStubComponent {
  readonly title = input<string>(undefined);
  readonly topbarView = input<TopbarView>(undefined);
  readonly imageFilePath = input<string>(undefined);
  readonly urlNavigate = output<string>();
}

@Component({ selector: 'app-wall', template: '' })
class WallStubComponent {
  readonly showAdminButton = input<boolean>(undefined);
  readonly showAdvanceButton = input<boolean>(undefined);
  readonly exhibit = input<Exhibit>(undefined);
  readonly changeTeam = output<string>();
  readonly sectionSelected = output<string>();
}

@Component({ selector: 'app-archive', template: '' })
class ArchiveStubComponent {
  readonly showAdminButton = input<boolean>(undefined);
  readonly changeTeam = output<string>();
  readonly sectionSelected = output<string>();
}

const EXHIBIT: Exhibit = {
  id: 'x1',
  name: 'Drill',
  description: 'Spring drill',
  collectionId: 'c1',
  currentMove: 1,
  currentInject: 1,
  dateCreated: new Date('2026-01-01T00:00:00Z'),
};
const TEAMS: Team[] = [
  {
    id: 't1',
    name: 'Blue Team',
    shortName: 'Blue',
    exhibitId: 'x1',
    users: [{ id: 'u1', name: 'Alice' }],
  },
];

// The test DOM never loads images, so tests fire load or error themselves.
class FakeImage {
  static last: FakeImage | undefined;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src = '';
  constructor() {
    FakeImage.last = this;
  }
}

async function renderHome(
  grants: PermissionGrants,
  queryParams: Record<string, string> = {},
  logoutCall: ComnAuthService['logout'] = vi.fn(() => Promise.resolve()),
  backgroundImage?: string,
  dark = false,
) {
  const signalR = {
    startConnection: vi.fn(() => Promise.resolve()),
    join: vi.fn(),
    switchTeam: vi.fn(),
  } satisfies Pick<SignalRService, 'startConnection' | 'join' | 'switchTeam'>;
  const xApi = {
    viewedExhibitArchive: vi.fn(() => of(null)),
    viewedExhibitWall: vi.fn(() => of(null)),
    viewedCard: vi.fn(() => of(null)),
    observedExhibitArchive: vi.fn(() => of(null)),
    observedExhibitWall: vi.fn(() => of(null)),
  } satisfies Pick<
    XApiService,
    | 'viewedExhibitArchive'
    | 'viewedExhibitWall'
    | 'viewedCard'
    | 'observedExhibitArchive'
    | 'observedExhibitWall'
  >;
  const cardApi = {
    getExhibitCardsByTeam: vi.fn(() => of([])),
  } satisfies ApiStub<CardService>;
  const teamCardApi = {
    getByExhibitTeam: vi.fn(() => of([])),
  } satisfies ApiStub<TeamCardService>;
  const userArticleApi = {
    getExhibitTeamUserArticles: vi.fn(() => of([])),
  } satisfies ApiStub<UserArticleService>;
  const route = activatedRouteStub(queryParams);
  const rendered = await renderComponent(HomeAppComponent, {
    imports: [
      MatButtonModule,
      MatCardModule,
      MatFormFieldModule,
      MatIconModule,
      MatInputModule,
      MatPaginatorModule,
      MatProgressSpinnerModule,
      MatSortModule,
      MatTableModule,
    ],
    childStubs: [
      { replace: TopbarComponent, with: TopbarStubComponent },
      { replace: WallComponent, with: WallStubComponent },
      { replace: ArchiveComponent, with: ArchiveStubComponent },
    ],
    providers: [
      ...permissionDataProviders(grants),
      {
        provide: ActivatedRoute,
        useValue: route.route,
      },
      { provide: SignalRService, useValue: signalR },
      { provide: XApiService, useValue: xApi },
      {
        provide: ComnSettingsService,
        // The home page reads only these keys.
        useValue: {
          settings: {
            AppTitle: 'Gallery',
            AppTopBarText: 'Gallery - Exercise Information Sharing',
            AppTopBarImage: '',
            AppLandingBackgroundImage: backgroundImage,
          },
        } satisfies Pick<ComnSettingsService, 'settings'>,
      },
      {
        provide: CrucibleThemeService,
        useValue: {
          isDarkMode: signal(dark).asReadonly(),
        } satisfies Pick<CrucibleThemeService, 'isDarkMode'>,
      },
      {
        provide: ComnAuthService,
        // UserDataService.setCurrentUser reads only profile.name and .sub.
        useValue: {
          user$: of({ profile: { sub: 'u1', name: 'Alice' } }),
          logout: logoutCall,
        } as unknown as Pick<ComnAuthService, 'user$' | 'logout'>,
      },
      {
        provide: CollectionService,
        useValue: {
          getMyCollections: vi.fn(() => of([{ id: 'c1', name: 'Exercise' }])),
        } satisfies ApiStub<CollectionService>,
      },
      {
        provide: ExhibitService,
        useValue: {
          getMyExhibits: vi.fn(() => of([structuredClone(EXHIBIT)])),
          getExhibit: vi.fn(() => of(structuredClone(EXHIBIT))),
        } satisfies ApiStub<ExhibitService>,
      },
      {
        provide: UserService,
        useValue: {
          getUsers: vi.fn(() => of([{ id: 'u1', name: 'Alice' }])),
        } satisfies ApiStub<UserService>,
      },
      {
        provide: TeamService,
        useValue: {
          getMyExhibitTeams: vi.fn(() => of(structuredClone(TEAMS))),
        } satisfies ApiStub<TeamService>,
      },
      {
        provide: CardService,
        useValue: cardApi,
      },
      {
        provide: TeamCardService,
        useValue: teamCardApi,
      },
      {
        provide: UserArticleService,
        useValue: userArticleApi,
      },
    ],
  });
  await rendered.fixture.whenStable();
  rendered.fixture.detectChanges();
  const stub = <T>(type: new (...args: never[]) => T) =>
    rendered.fixture.debugElement.query(By.directive(type))
      ?.componentInstance as T | undefined;
  return {
    ...rendered,
    signalR,
    xApi,
    stub,
    cardApi,
    teamCardApi,
    userArticleApi,
    setQueryParams: route.setQueryParams,
  };
}

describe('HomeAppComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    // startup() writes the window title into #appTitle (index.html).
    const title = document.createElement('span');
    title.id = 'appTitle';
    document.body.appendChild(title);
    onTestFinished(() => title.remove());
    // The template's console.log calls in applyFilter are not under test.
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  /**
   * Verifies: without an exhibit in the URL the user's exhibits are listed with their collection, and the hub is joined.
   * Interacts with: ExhibitService.getMyExhibits, CollectionService.getMyCollections via the real data services; SignalRService stub.
   * Data: no query params; exhibit Drill in collection Exercise.
   */
  it('lists my exhibits', async () => {
    const { signalR } = await renderHome({ system: [] });

    const table = within(screen.getByRole('table'));
    expect(table.getByText('Drill')).toBeInTheDocument();
    expect(table.getByText('Exercise')).toBeInTheDocument();
    expect(signalR.startConnection).toHaveBeenCalledWith(ApplicationArea.home);
    expect(signalR.join).toHaveBeenCalledOnce();
  });

  describe('top bar title', () => {
    const topbarTitle = (stub: (t: typeof TopbarStubComponent) => unknown) =>
      (stub(TopbarStubComponent) as TopbarStubComponent | undefined)?.title();

    /**
     * Verifies: the exhibit list keeps AppTopBarText in the top bar.
     * Interacts with: ComnSettingsService.settings (stub), TopbarStubComponent title input.
     * Data: no query params.
     */
    it('shows AppTopBarText on the exhibit list', async () => {
      const { stub } = await renderHome({ system: [] });

      expect(topbarTitle(stub)).toBe('Gallery - Exercise Information Sharing');
    });

    /**
     * Verifies: an open exhibit's name is shown in the top bar after AppTitle, on both the wall and the archive.
     * Interacts with: ExhibitService.getExhibit via the real ExhibitDataService and ExhibitQuery, TopbarStubComponent title input.
     * Data: ?exhibit=x1 with section wall, then archive; exhibit x1 named Drill.
     */
    it.each(['wall', 'archive'])(
      'names the open exhibit on the %s',
      async (section) => {
        const { stub } = await renderHome(
          { system: [SystemPermission.ViewExhibits] },
          { exhibit: 'x1', section },
        );

        expect(topbarTitle(stub)).toBe('Gallery - Drill');
      },
    );

    /**
     * Verifies: a rename of the open exhibit (as a SignalR update writes it to the store) updates the top bar, and a cleared name falls back to AppTopBarText.
     * Interacts with: real ExhibitStore and ExhibitQuery.selectActive, TopbarStubComponent title input.
     * Data: ?exhibit=x1&section=wall; x1 renamed to Night Drill, then to an empty name.
     */
    it('follows a rename of the open exhibit', async () => {
      const { stub, fixture } = await renderHome(
        { system: [SystemPermission.ViewExhibits] },
        { exhibit: 'x1', section: 'wall' },
      );
      const store = TestBed.inject(ExhibitStore);

      store.update('x1', { name: 'Night Drill' });
      fixture.detectChanges();
      expect(topbarTitle(stub)).toBe('Gallery - Night Drill');

      store.update('x1', { name: '' });
      fixture.detectChanges();
      expect(topbarTitle(stub)).toBe('Gallery - Exercise Information Sharing');
    });

    /**
     * Verifies: when the open exhibit leaves the store (as a SignalR delete removes it), its name leaves the top bar.
     * Interacts with: real ExhibitStore and ExhibitQuery.selectActive, TopbarStubComponent title input.
     * Data: ?exhibit=x1&section=wall; x1 removed from the store.
     */
    it('drops the name of an exhibit that is removed', async () => {
      const { stub, fixture } = await renderHome(
        { system: [SystemPermission.ViewExhibits] },
        { exhibit: 'x1', section: 'wall' },
      );
      expect(topbarTitle(stub)).toBe('Gallery - Drill');

      TestBed.inject(ExhibitStore).remove('x1');
      fixture.detectChanges();

      expect(topbarTitle(stub)).toBe('Gallery - Exercise Information Sharing');
    });

    /**
     * Verifies: going back to the exhibit list puts AppTopBarText back in the top bar.
     * Interacts with: the route subscription in startup(), TopbarStubComponent title input.
     * Data: ?exhibit=x1&section=wall, then no query params.
     */
    it('restores AppTopBarText on leaving the exhibit', async () => {
      const { stub, fixture, setQueryParams } = await renderHome(
        { system: [SystemPermission.ViewExhibits] },
        { exhibit: 'x1', section: 'wall' },
      );
      expect(topbarTitle(stub)).toBe('Gallery - Drill');

      setQueryParams({});
      await fixture.whenStable();
      fixture.detectChanges();

      expect(topbarTitle(stub)).toBe('Gallery - Exercise Information Sharing');
    });

    /**
     * Verifies: switching to another exhibit does not keep the previous exhibit's name while the new one has not loaded.
     * Interacts with: the route subscription in startup(), ExhibitQuery.getEntity, TopbarStubComponent title input.
     * Data: ?exhibit=x1&section=wall, then ?exhibit=x2&section=wall; the getExhibit stub only ever returns x1, so x2 never loads.
     */
    it('drops the previous name while the next exhibit loads', async () => {
      const { stub, fixture, setQueryParams } = await renderHome(
        { system: [SystemPermission.ViewExhibits] },
        { exhibit: 'x1', section: 'wall' },
      );

      setQueryParams({ exhibit: 'x2', section: 'wall' });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(topbarTitle(stub)).toBe('Gallery - Exercise Information Sharing');
    });
  });

  /**
   * Verifies: a user with an administration permission gets the Administration button, which opens the admin area.
   * Interacts with: real PermissionDataService.canViewAdministration; Router.navigate (spied).
   * Data: system ViewUsers; no exhibit.
   */
  it('offers Administration with a system permission', async () => {
    await renderHome({ system: [SystemPermission.ViewUsers] });
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);

    await userEvent.setup().click(screen.getByTitle('Administration'));

    expect(navigate).toHaveBeenCalledWith(['/admin'], {
      queryParams: { exhibit: '' },
    });
  });

  /**
   * Verifies: a user who manages an exhibit but holds no system permission (near miss) gets no Administration button.
   * Interacts with: real PermissionDataService.canViewAdministration.
   * Data: ManageExhibit on x1; no exhibit in the URL.
   */
  it('hides Administration without a system permission', async () => {
    await renderHome({
      exhibit: [
        { exhibitId: 'x1', permissions: [ExhibitPermission.ManageExhibit] },
      ],
    });

    expect(screen.queryByTitle('Administration')).not.toBeInTheDocument();
  });

  /**
   * Verifies: on the wall of an exhibit the user manages, the wall gets the admin and advance buttons.
   * Interacts with: canViewAdministration, canManageCurrentExhibit, WallStubComponent inputs.
   * Data: ?exhibit=x1&section=wall; system ViewExhibits and ManageExhibit on x1.
   */
  it('passes the admin and advance buttons to the wall of a managed exhibit', async () => {
    const { stub } = await renderHome(
      {
        system: [SystemPermission.ViewExhibits],
        exhibit: [
          { exhibitId: 'x1', permissions: [ExhibitPermission.ManageExhibit] },
        ],
      },
      { exhibit: 'x1', section: 'wall' },
    );

    expect(stub(WallStubComponent)?.showAdminButton()).toBe(true);
    expect(stub(WallStubComponent)?.showAdvanceButton()).toBe(true);
    expect(stub(WallStubComponent)?.exhibit()?.id).toBe('x1');
  });

  /**
   * Verifies: each value canManageExhibit accepts, held alone, gives the wall the advance button.
   * Interacts with: canManageCurrentExhibit (real PermissionDataService.canManageExhibit), WallStubComponent inputs.
   * Data: ?exhibit=x1&section=wall; per row, exactly system ManageExhibits or exactly ManageExhibit on x1.
   */
  it.each(
    (
      [
        [
          'system ManageExhibits',
          { system: [SystemPermission.ManageExhibits] },
        ],
        [
          'ManageExhibit on x1',
          {
            exhibit: [
              {
                exhibitId: 'x1',
                permissions: [ExhibitPermission.ManageExhibit],
              },
            ],
          },
        ],
      ] satisfies [string, PermissionGrants][]
    ).map(([label, grants]) => ({ label, grants })),
  )(
    'passes the advance button to the wall with exactly $label',
    async ({ grants }) => {
      const { stub } = await renderHome(grants, {
        exhibit: 'x1',
        section: 'wall',
      });

      expect(stub(WallStubComponent)?.showAdvanceButton()).toBe(true);
    },
  );

  /**
   * Verifies: a neighbouring system permission (EditExhibits, a near miss for system ManageExhibits) gives the wall no advance button.
   * Interacts with: canManageCurrentExhibit, WallStubComponent inputs.
   * Data: ?exhibit=x1&section=wall; system EditExhibits only.
   */
  it('passes no advance button with system EditExhibits', async () => {
    const { stub } = await renderHome(
      { system: [SystemPermission.EditExhibits] },
      { exhibit: 'x1', section: 'wall' },
    );

    expect(stub(WallStubComponent)?.showAdvanceButton()).toBe(false);
    expect(stub(WallStubComponent)?.exhibit()?.id).toBe('x1');
  });

  /**
   * Verifies: without manage rights on this exhibit (Edit on it, Manage on another) the wall gets no advance button, and without a system permission no admin button.
   * Interacts with: canManageCurrentExhibit, canViewAdministration, WallStubComponent inputs.
   * Data: ?exhibit=x1&section=wall; EditExhibit on x1 and ManageExhibit on x2.
   */
  it('passes no advance button for an exhibit the user does not manage', async () => {
    const { stub } = await renderHome(
      {
        exhibit: [
          { exhibitId: 'x1', permissions: [ExhibitPermission.EditExhibit] },
          { exhibitId: 'x2', permissions: [ExhibitPermission.ManageExhibit] },
        ],
      },
      { exhibit: 'x1', section: 'wall' },
    );

    expect(stub(WallStubComponent)?.showAdvanceButton()).toBe(false);
    expect(stub(WallStubComponent)?.showAdminButton()).toBe(false);
  });

  /**
   * Verifies: the archive section gets showAdminButton from the system permissions, and the user's own team is selected and its cards, team cards and articles loaded.
   * Interacts with: ArchiveStubComponent inputs, TeamService.getMyExhibitTeams, real TeamQuery, SignalRService.switchTeam, CardService / TeamCardService / UserArticleService through the real data services.
   * Data: ?exhibit=x1&section=archive; system ViewUsers; Alice (u1) on Blue (t1).
   */
  it('opens the archive on my team and loads its data', async () => {
    const { stub, signalR, cardApi, teamCardApi, userArticleApi } =
      await renderHome(
        { system: [SystemPermission.ViewUsers] },
        { exhibit: 'x1', section: 'archive' },
      );

    expect(stub(ArchiveStubComponent)?.showAdminButton()).toBe(true);
    expect(stub(WallStubComponent)).toBeUndefined();
    expect(TestBed.inject(TeamQuery).getActiveId()).toBe('t1');
    expect(signalR.switchTeam).toHaveBeenCalledWith('t1', 't1');
    expect(cardApi.getExhibitCardsByTeam).toHaveBeenCalledWith('x1', 't1');
    expect(teamCardApi.getByExhibitTeam).toHaveBeenCalledWith('x1', 't1');
    expect(userArticleApi.getExhibitTeamUserArticles).toHaveBeenCalledWith(
      'x1',
      't1',
    );
  });

  /**
   * Verifies: without a system permission (a near miss: manage rights on the exhibit only) the archive gets showAdminButton false.
   * Interacts with: canViewAdministration, ArchiveStubComponent inputs.
   * Data: ?exhibit=x1&section=archive; ManageExhibit on x1.
   */
  it('passes no admin button to the archive without a system permission', async () => {
    const { stub } = await renderHome(
      {
        exhibit: [
          { exhibitId: 'x1', permissions: [ExhibitPermission.ManageExhibit] },
        ],
      },
      { exhibit: 'x1', section: 'archive' },
    );

    expect(stub(ArchiveStubComponent)?.showAdminButton()).toBe(false);
  });

  /**
   * Verifies: opening the archive of one's own team sends no xAPI "viewed" statement, because the route handler sends it only when a team is already selected and changeTeam() sends only "observed" statements (current behavior).
   * Interacts with: XApiService stub, the route subscription in startup(), changeTeam().
   * Data: ?exhibit=x1&section=archive; system ViewUsers; Alice (u1) on Blue.
   */
  it('sends no viewed statement for the first view of my own archive', async () => {
    const { xApi } = await renderHome(
      { system: [SystemPermission.ViewUsers] },
      { exhibit: 'x1', section: 'archive' },
    );

    // Current behavior; see agent-docs/ui-test-bugs/gallery.ui.md.
    expect(xApi.viewedExhibitArchive).not.toHaveBeenCalled();
    expect(xApi.observedExhibitArchive).not.toHaveBeenCalled();
  });
  /**
   * Verifies: a failed direct logout escapes as an unhandled rejection (current behavior).
   * Interacts with: the real logout method and ComnAuthService.logout.
   * Data: rendered home page; the sign-out redirect rejects.
   */
  it('lets a failed direct logout escape unhandled', async () => {
    const failure = new Error('sign-out redirect failed');
    const errors = captureUnhandledRejections();
    let calls = 0;
    const { fixture } = await renderHome({}, {}, () => {
      calls++;
      return Promise.reject(failure);
    });

    fixture.componentInstance.logout();
    await flush();

    expect(calls).toBe(1);
    expect(errors).toEqual([failure]);
  });

  describe('landing background', () => {
    beforeEach(() => vi.stubGlobal('Image', FakeImage));
    afterEach(() => {
      vi.unstubAllGlobals();
      FakeImage.last = undefined;
    });

    /**
     * Verifies: the exhibit list shows the background image named in settings once it loads.
     * Interacts with: ComnSettingsService.settings (stub), a stubbed Image, HomeAppComponent template.
     * Data: AppLandingBackgroundImage set to a relative asset URL; the image load event fires; no exhibit in the URL.
     */
    it('shows the landing background once the image loads', async () => {
      const { fixture, container } = await renderHome(
        {},
        {},
        undefined,
        '/assets/local/landing-background.jpg',
      );

      expect(FakeImage.last?.src).toBe('/assets/local/landing-background.jpg');
      FakeImage.last!.onload!();
      fixture.detectChanges();

      const page = container.querySelector(
        '.app-home-container',
      ) as HTMLElement;
      expect(page.style.getPropertyValue('--crucible-landing-background')).toBe(
        'url("/assets/local/landing-background.jpg")',
      );
      expect(page.classList.contains('crucible-landing-background')).toBe(true);
    });

    /**
     * Verifies: in dark mode the image gets the near-black tint, so the page stays dark.
     * Interacts with: ComnSettingsService.settings and CrucibleThemeService.isDarkMode (stubs), a stubbed Image.
     * Data: AppLandingBackgroundImage set, dark mode on; the image load event fires.
     */
    it('tints the landing background in dark mode', async () => {
      const { fixture, container } = await renderHome(
        {},
        {},
        undefined,
        '/assets/local/landing-background-dark.jpg',
        true,
      );

      FakeImage.last!.onload!();
      fixture.detectChanges();

      const page = container.querySelector(
        '.app-home-container',
      ) as HTMLElement;
      expect(page.style.backgroundImage).toContain('linear-gradient');
      expect(page.style.backgroundImage).toContain(
        '/assets/local/landing-background-dark.jpg',
      );
    });

    /**
     * Verifies: an image that fails to load leaves the normal page background, as if unset.
     * Interacts with: ComnSettingsService.settings (stub), a stubbed Image, HomeAppComponent template.
     * Data: AppLandingBackgroundImage set to a missing image; the image error event fires.
     */
    it('keeps the normal background when the image fails to load', async () => {
      const { fixture, container } = await renderHome(
        {},
        {},
        undefined,
        '/assets/local/missing.jpg',
      );

      FakeImage.last!.onerror?.();
      fixture.detectChanges();

      const page = container.querySelector(
        '.app-home-container',
      ) as HTMLElement;
      expect(page.style.getPropertyValue('--crucible-landing-background')).toBe(
        '',
      );
      expect(page.classList.contains('crucible-landing-background')).toBe(
        false,
      );
    });

    /**
     * Verifies: without the setting, no image is requested and the normal page background is kept.
     * Interacts with: ComnSettingsService.settings (stub), a stubbed Image, HomeAppComponent template.
     * Data: AppLandingBackgroundImage unset.
     */
    it('keeps the normal background without the setting', async () => {
      const { container } = await renderHome({});

      expect(FakeImage.last).toBeUndefined();
      const page = container.querySelector(
        '.app-home-container',
      ) as HTMLElement;
      expect(page.classList.contains('crucible-landing-background')).toBe(
        false,
      );
    });

    /**
     * Verifies: an open exhibit (wall or archive) does not get the landing background, even once the image loads.
     * Interacts with: ComnSettingsService.settings (stub), a stubbed Image, HomeAppComponent template.
     * Data: AppLandingBackgroundImage set; ?exhibit=x1&section=wall; the image load event fires.
     */
    it('shows no landing background behind an open exhibit', async () => {
      const { fixture, container } = await renderHome(
        { system: [SystemPermission.ViewExhibits] },
        { exhibit: 'x1', section: 'wall' },
        undefined,
        '/assets/local/landing-background-exhibit.jpg',
      );

      FakeImage.last!.onload!();
      fixture.detectChanges();

      const page = container.querySelector(
        '.app-home-container',
      ) as HTMLElement;
      expect(page.style.getPropertyValue('--crucible-landing-background')).toBe(
        '',
      );
      expect(page.classList.contains('crucible-landing-background')).toBe(
        false,
      );
    });
  });
});
