// Copyright 2022 Carnegie Mellon University. All Rights Reserved.
// Released under a MIT (SEI)-style license. See LICENSE.md in the project root for license information.

import { CollectionStore } from './collection.store';
import { CollectionQuery } from './collection.query';
import { Injectable, inject } from '@angular/core';
import { UntypedFormControl } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { Router, ActivatedRoute } from '@angular/router';
import { Collection, CollectionService } from 'src/app/generated/api';
import {
  catchError,
  finalize,
  map,
  switchMap,
  take,
  tap,
} from 'rxjs/operators';
import { BehaviorSubject, Observable, combineLatest, of, Subject } from 'rxjs';
import { PermissionDataService } from '../permission/permission-data.service';
import { MatSnackBar } from '@angular/material/snack-bar';

@Injectable({
  providedIn: 'root',
})
export class CollectionDataService {
  private collectionStore = inject(CollectionStore);
  private collectionQuery = inject(CollectionQuery);
  private collectionService = inject(CollectionService);
  private permissionDataService = inject(PermissionDataService);
  private snackBar = inject(MatSnackBar);
  private router = inject(Router);
  private activatedRoute = inject(ActivatedRoute);

  private _requestedCollectionId: string;
  private _requestedCollectionId$ = this.activatedRoute.queryParamMap.pipe(
    map((params) => params.get('collectionId') || ''),
  );
  readonly CollectionList: Observable<Collection[]>;
  readonly filterControl = new UntypedFormControl();
  private filterTerm: Observable<string>;
  private sortColumn: Observable<string>;
  private sortIsAscending: Observable<boolean>;
  private _pageEvent: PageEvent = { length: 0, pageIndex: 0, pageSize: 10 };
  readonly pageEvent = new BehaviorSubject<PageEvent>(this._pageEvent);
  private pageSize: Observable<number>;
  private pageIndex: Observable<number>;
  // Both load() and loadMine() replace the whole store, so they must not race.
  // Funneling them through one subject + switchMap makes the newest request
  // win and cancels the superseded one instead of discarding its response.
  private collectionsLoad$ = new Subject<'all' | 'mine'>();

  constructor() {
    const activatedRoute = this.activatedRoute;

    this.filterTerm = activatedRoute.queryParamMap.pipe(
      map((params) => params.get('collectionmask') || ''),
    );
    this.filterControl.valueChanges.subscribe((term) => {
      this.router.navigate([], {
        queryParams: { collectionmask: term },
        queryParamsHandling: 'merge',
      });
    });
    this.sortColumn = activatedRoute.queryParamMap.pipe(
      map((params) => params.get('sorton') || 'name'),
    );
    this.sortIsAscending = activatedRoute.queryParamMap.pipe(
      map((params) => (params.get('sortdir') || 'asc') === 'asc'),
    );
    this.pageSize = activatedRoute.queryParamMap.pipe(
      map((params) => parseInt(params.get('pagesize') || '20', 10)),
    );
    this.pageIndex = activatedRoute.queryParamMap.pipe(
      map((params) => parseInt(params.get('pageindex') || '0', 10)),
    );
    this.CollectionList = combineLatest([
      this.collectionQuery.selectAll(),
      this.filterTerm,
      this.sortColumn,
      this.sortIsAscending,
      this.pageSize,
      this.pageIndex,
    ]).pipe(
      map(
        ([
          items,
          filterTerm,
          sortColumn,
          sortIsAscending,
          pageSize,
          pageIndex,
        ]) =>
          items
            ? (items as Collection[])
                .sort((a: Collection, b: Collection) =>
                  this.sortCollections(a, b, sortColumn, sortIsAscending),
                )
                .filter(
                  (collection) =>
                    ('' + collection.description)
                      .toLowerCase()
                      .includes(filterTerm.toLowerCase()) ||
                    collection.id
                      .toLowerCase()
                      .includes(filterTerm.toLowerCase()),
                )
            : [],
      ),
    );
    // The service is root-provided, so this subscription lives for the
    // application's lifetime. set() already clears the loading flag, on both
    // the success and the caught-error path.
    this.collectionsLoad$
      .pipe(
        tap(() => this.collectionStore.setLoading(true)),
        switchMap((scope) =>
          (scope === 'all'
            ? this.collectionService.getCollections()
            : this.collectionService.getMyCollections()
          ).pipe(catchError(() => of([] as Collection[]))),
        ),
      )
      .subscribe((collections) => this.collectionStore.set(collections));
  }

  private sortCollections(
    a: Collection,
    b: Collection,
    column: string,
    isAsc: boolean,
  ) {
    switch (column) {
      case 'description':
        return (
          (a.description.toLowerCase() < b.description.toLowerCase() ? -1 : 1) *
          (isAsc ? 1 : -1)
        );
      case 'dateCreated':
        return (
          (a.dateCreated.valueOf() < b.dateCreated.valueOf() ? -1 : 1) *
          (isAsc ? 1 : -1)
        );
      default:
        return 0;
    }
  }

  load() {
    this.collectionsLoad$.next('all');
  }

  loadMine() {
    this.collectionsLoad$.next('mine');
  }

  loadById(id: string) {
    this.collectionStore.setLoading(true);
    return this.collectionService
      .getCollection(id)
      .pipe(
        finalize(() => this.collectionStore.setLoading(false)),
        take(1),
      )
      .subscribe((s) => {
        this.collectionStore.upsert(s.id, { ...s });
      });
  }

  unload() {
    this.collectionStore.set([]);
  }

  add(collection: Collection) {
    this.collectionStore.setLoading(true);
    this.collectionService
      .createCollection(collection)
      .pipe(
        switchMap((s) =>
          this.permissionDataService.emitAfterLoading(
            s,
            this.permissionDataService.loadCollectionPermissions(),
          ),
        ),
        tap(() => {
          this.collectionStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe((s) => {
        this.collectionStore.add(s);
      });
  }

  copy(id: string) {
    this.collectionStore.setLoading(true);
    this.collectionService
      .copyCollection(id)
      .pipe(
        switchMap((s) =>
          this.permissionDataService.emitAfterLoading(
            s,
            this.permissionDataService.loadCollectionPermissions(),
          ),
        ),
        tap(() => {
          this.collectionStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe(
        (s) => {
          this.collectionStore.add(s);
        },
        (error) => {
          this.collectionStore.setLoading(false);
        },
      );
  }

  updateCollection(collection: Collection) {
    this.collectionStore.setLoading(true);
    this.collectionService
      .updateCollection(collection.id, collection)
      .pipe(
        tap(() => {
          this.collectionStore.setLoading(false);
        }),
        take(1),
      )
      .subscribe((n) => {
        this.updateStore(n);
      });
  }

  delete(id: string) {
    this.collectionService
      .deleteCollection(id)
      .pipe(take(1))
      .subscribe((r) => {
        this.deleteFromStore(id);
      });
  }

  downloadJson(id: string) {
    return this.collectionService.downloadJson(id);
  }

  uploadJson(file: File) {
    this.collectionStore.setLoading(true);
    this.collectionService
      .uploadJsonFiles(file)
      .pipe(
        switchMap((s) =>
          this.permissionDataService.emitAfterLoading(
            s,
            this.permissionDataService.loadCollectionPermissions(),
          ),
        ),
      )
      .subscribe({
        next: (collection) => {
          this.collectionStore.upsert(collection.id, collection);
          this.collectionStore.setLoading(false);
        },
        error: (err) => {
          this.collectionStore.setLoading(false);
          const message =
            err?.error?.detail ||
            err?.error?.title ||
            'The uploaded file could not be processed.';
          this.snackBar.open(message, 'OK', { duration: 5000 });
        },
      });
  }
  setActive(id: string) {
    this.collectionStore.setActive(id);
  }

  setPageEvent(pageEvent: PageEvent) {
    this.collectionStore.update({ pageEvent: pageEvent });
  }

  updateStore(collection: Collection) {
    this.collectionStore.upsert(collection.id, collection);
  }

  deleteFromStore(id: string) {
    this.collectionStore.remove(id);
  }
}
