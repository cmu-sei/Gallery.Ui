// Copyright 2024 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the collection root for license information.

import { Injectable, Injector, inject } from '@angular/core';
import {
  BehaviorSubject,
  combineLatest,
  defer,
  forkJoin,
  Observable,
  of,
} from 'rxjs';
import { catchError, map, tap, take } from 'rxjs/operators';
import {
  ExhibitPermission,
  ExhibitPermissionClaim,
  ExhibitPermissionsService,
  CollectionPermission,
  CollectionPermissionClaim,
  CollectionPermissionsService,
  SystemPermission,
  SystemPermissionsService,
} from 'src/app/generated/api';
import { SystemMessageService } from 'src/app/services/system-message/system-message.service';

@Injectable({
  providedIn: 'root',
})
export class PermissionDataService {
  private permissionsService = inject(SystemPermissionsService);
  private exhibitPermissionsService = inject(ExhibitPermissionsService);
  private collectionPermissionsService = inject(CollectionPermissionsService);

  private injector = inject(Injector);

  private requestCount = 0;
  private storedRequest: Record<string, number> = {};

  private _permissions: SystemPermission[] = [];
  get permissions(): SystemPermission[] {
    return this._permissions;
  }

  private _ExhibitPermissions: ExhibitPermissionClaim[] = [];
  get ExhibitPermissions(): ExhibitPermissionClaim[] {
    return this._ExhibitPermissions;
  }

  private _collectionPermissions: CollectionPermissionClaim[] = [];
  get collectionPermissions(): CollectionPermissionClaim[] {
    return this._collectionPermissions;
  }

  load(): Observable<SystemPermission[]> {
    return this.permissionsService.getMySystemPermissions().pipe(
      take(1),
      tap((x) => (this._permissions = x)),
    );
  }

  hasPermission(permission: SystemPermission) {
    return this._permissions.includes(permission);
  }

  canViewAdministration() {
    const adminPermissions = [
      SystemPermission.ViewCollections,
      SystemPermission.EditCollections,
      SystemPermission.ManageCollections,
      SystemPermission.CreateCollections,
      SystemPermission.ViewExhibits,
      SystemPermission.EditExhibits,
      SystemPermission.ManageExhibits,
      SystemPermission.CreateExhibits,
      SystemPermission.ViewUsers,
      SystemPermission.ManageUsers,
      SystemPermission.ViewRoles,
      SystemPermission.ManageRoles,
      SystemPermission.ViewGroups,
      SystemPermission.ManageGroups,
    ];

    return this._permissions.some((perm) => adminPermissions.includes(perm));
  }

  loadExhibitPermissions(): Observable<ExhibitPermissionClaim[]> {
    return this.keepLatest(
      'exhibit',
      () => this.exhibitPermissionsService.getMyExhibitPermissions(),
      (x) => (this._ExhibitPermissions = x),
    );
  }

  loadCollectionPermissions(): Observable<CollectionPermissionClaim[]> {
    return this.keepLatest(
      'collection',
      () => this.collectionPermissionsService.getMyCollectionPermissions(),
      (x) => (this._collectionPermissions = x),
    );
  }

  /**
   * Waits for the given permission loads, then emits the item. Creating an item
   * gives its creator permissions on it, so the item's buttons need these before
   * it is shown. A failed load is reported, but doesn't hold back the item
   * or the other loads.
   */
  emitAfterLoading<T>(item: T, ...loads: Observable<unknown>[]): Observable<T> {
    return forkJoin(
      loads.map((load) =>
        load.pipe(
          catchError((error) => {
            console.error(error);
            this.injector
              .get(SystemMessageService)
              .displayMessage(
                'Some Details Not Loaded',
                (item ? 'Your change was saved, but some' : 'Some') +
                  ' of your permissions or details could not be loaded, so some buttons may be disabled. Reload the page to try again.',
              );
            return of(undefined);
          }),
        ),
      ),
    ).pipe(map(() => item));
  }

  /**
   * Stores a response unless a later request's response is already stored, so a
   * slow request from before a change can't bring back the old permissions.
   */
  private keepLatest<T>(
    key: string,
    request: () => Observable<T>,
    store: (value: T) => void,
  ): Observable<T> {
    return defer(() => {
      const order = ++this.requestCount;
      return request().pipe(
        take(1),
        tap((value) => {
          if (order > (this.storedRequest[key] ?? 0)) {
            this.storedRequest[key] = order;
            store(value);
          }
        }),
      );
    });
  }

  canEditExhibit(ExhibitId: string): boolean {
    return this.canExhibit(
      SystemPermission.EditExhibits,
      ExhibitId,
      ExhibitPermission.EditExhibit,
    );
  }

  canViewCollection(collectionId: string): boolean {
    return this.canCollection(
      SystemPermission.ViewCollections,
      collectionId,
      CollectionPermission.ViewCollection,
    );
  }

  canEditCollection(collectionId: string): boolean {
    return this.canCollection(
      SystemPermission.EditCollections,
      collectionId,
      CollectionPermission.EditCollection,
    );
  }

  canManageExhibit(ExhibitId: string): boolean {
    return this.canExhibit(
      SystemPermission.ManageExhibits,
      ExhibitId,
      ExhibitPermission.ManageExhibit,
    );
  }

  canManageCollection(collectionId: string): boolean {
    return this.canCollection(
      SystemPermission.ManageCollections,
      collectionId,
      CollectionPermission.ManageCollection,
    );
  }

  private canExhibit(
    permission: SystemPermission,
    exhibitId?: string,
    exhibitPermission?: ExhibitPermission,
  ) {
    const permissions = this._permissions;
    const exhibitPermissionClaims = this._ExhibitPermissions;
    if (permissions.includes(permission)) {
      return true;
    } else if (exhibitId !== null && exhibitPermission !== null) {
      const exhibitPermissionClaim = exhibitPermissionClaims.find(
        (x) => x.exhibitId === exhibitId,
      );

      if (
        exhibitPermissionClaim &&
        exhibitPermissionClaim.permissions.includes(exhibitPermission)
      ) {
        return true;
      }
    }

    return false;
  }

  private canCollection(
    permission: SystemPermission,
    collectionId?: string,
    collectionPermission?: CollectionPermission,
  ) {
    const permissions = this._permissions;
    const collectionPermissionClaims = this._collectionPermissions;
    if (permissions.includes(permission)) {
      return true;
    } else if (collectionId !== null && collectionPermission !== null) {
      const collectionPermissionClaim = collectionPermissionClaims.find(
        (x) => x.collectionId === collectionId,
      );

      if (
        collectionPermissionClaim &&
        collectionPermissionClaim.permissions.includes(collectionPermission)
      ) {
        return true;
      }
    }

    return false;
  }
}
